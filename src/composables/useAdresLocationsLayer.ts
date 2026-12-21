import { pickingBuilding } from './buildingPicker';
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import AdresLocationsAPI, { mapOffer, hasMapPin, category, ListingsRequestError, type Portal, type AddressOffer, type AdresLocation } from '@/api/adresLocations';

import { offerId, type MapPick } from '@/api/mapResults';
import { isAuthenticated, userProfile } from '@/services/auth';

const PURPLE = '#7c3aed';
const PURPLE_TRANSLUCENT = 'rgba(124, 58, 237, 0.3)';
const EMPTY_CLOCKS = { address: null, bgproperties: null, home2u: null, imoti: null, imot: null };
const SALES_REFRESH_MS = 180_000;
const REQUEST_TIMEOUT_MS = 12_000;
type Snapshot = Awaited<ReturnType<typeof AdresLocationsAPI.current>>;
const byNeighborhood = (a: AddressOffer, b: AddressOffer) =>
    (a.neighborhood ?? '').localeCompare(b.neighborhood ?? '') || a.offer_id - b.offer_id;

export function useAdresLocationsLayer() {
    const showAdresLocations = ref(false);
    const sale = ref(false);
    const all = shallowRef<AddressOffer[]>([]);
    const archived = shallowRef<AddressOffer[]>([]);
    const scanStatus = ref<Partial<Record<Portal, string>>>({});
    const clocks = ref<Record<Portal, string | null>>(EMPTY_CLOCKS);
    const filters = reactive({ source: '', kind: '', maxRent: '' as number | '', minArea: '' as number | '' });
    const kinds = computed(() => [...new Set([...all.value, ...archived.value].map(category))].sort());
    function matches(o: AddressOffer) {
        return (!filters.source || filters.source === o.source)
            && (!filters.kind || filters.kind === category(o))
            && (filters.maxRent === '' || (o.price_eur != null && o.price_eur <= filters.maxRent))
            && (filters.minArea === '' || (o.area_max_sqm ?? o.area_sqm ?? 0) >= filters.minArea);
    }
    const filtered = computed(() => all.value.filter(matches));
    const listings = computed(() => filtered.value.map(mapOffer).filter((o): o is AdresLocation => !!o));
    const unplacedOffers = shallowRef<AddressOffer[]>();
    const unplacedFailed = ref(false);
    const unplacedPublishedCount = ref<number>();
    const hasFullMapSnapshot = ref(false);
    const hiddenPins = computed(() => all.value.filter(o => !hasMapPin(o)));
    const unplaced = computed(() => [...hiddenPins.value, ...unplacedOffers.value ?? []].filter(matches));
    const unplacedReady = computed(() => !sale.value || hasFullMapSnapshot.value || !!unplacedOffers.value);
    const unplacedCount = computed(() => unplacedReady.value
        ? unplaced.value.length
        : unplacedPublishedCount.value == null ? undefined : hiddenPins.value.length + unplacedPublishedCount.value);
    const inventoryCount = computed(() => all.value.length +
        (unplacedOffers.value?.length ?? unplacedPublishedCount.value ?? 0));
    const matchInventory = computed(() => unplacedOffers.value ? [...all.value, ...unplacedOffers.value] : all.value);
    const request = ref<{source?:Portal; id:number; candidate?:string}>();
    const currentOffer = computed(() => showAdresLocations.value && request.value
        ? filtered.value.find(o=>o.offer_id===request.value!.id && o.source===request.value!.source) : undefined);
    function inspect(offer?:AddressOffer, candidate?:string) {
        request.value = offer ? {source:offer.source, id:offer.offer_id, candidate} : undefined;
    }
    const archive = computed(() => archived.value.filter(matches));
    const observedAt = ref<string | null>(null);
    const failed = ref(false);
    const loading = ref(false);
    const hasSnapshot = ref(false);
    const details = shallowRef<Snapshot>();
    const detailsFailed = ref(false);
    const detailOffers = computed(() => (details.value?.offers ?? all.value).filter(matches));
    const detailsReady = computed(() => !sale.value || !!details.value);
    const offerHistories = computed(() => new Map(
        details.value?.offers.map(o => [offerId(o), o.history]),
    ));


    const picked = shallowRef<MapPick>();
    watch([sale, showAdresLocations, filters], () => { picked.value = undefined; });
    const groupId = (o: AdresLocation) => o.resolution?.building_id || o.lng + ',' + o.lat;


    function buildGeoJSON(data: AdresLocation[]): GeoJSON.FeatureCollection {
        const groups = new Map<string, number>();
        for (const o of data) groups.set(groupId(o), (groups.get(groupId(o)) ?? 0) + 1);
        const seen = new Set<string>();
        const markers = data.filter(o => {
            const id = groupId(o);
            if (seen.has(id)) return false;
            seen.add(id);
            return true;
        });
        return {
            type: 'FeatureCollection',
            features: markers.map(l => ({
                type: 'Feature' as const,
                geometry: {
                    type: 'Point' as const,
                    coordinates: [l.lng, l.lat],
                },
                properties: {
                    confirmed: !!l.resolution?.building_id,
                    count: groups.get(groupId(l)),
                    portal: l.source ?? "address",
                    offer_id: l.offer_id,
                    property_type: l.property_type ?? '',
                },
            })),
        };
    }

    function pickOffer(offer: AdresLocation) {
        const id = groupId(offer);
        picked.value = {
            center: [offer.lng, offer.lat],
            ids: new Set(listings.value.filter(o => groupId(o) === id).map(offerId)),
        };
    }

    const snapshots = new Map<boolean, { snapshot: Snapshot; loadedAt: number }>();
    let mapRequest: AbortController | undefined;
    let detailsRequest: AbortController | undefined;
    let unplacedRequest: AbortController | undefined;
    let currentMap: MapLibreMap | null = null;

    function applySnapshot(snapshot?: Snapshot, keepDetails = false) {
        all.value = snapshot?.offers ?? [];
        if (snapshot?.complete || !keepDetails) details.value = snapshot?.complete ? snapshot : undefined;
        archived.value = details.value?.archive ?? [];
        scanStatus.value = snapshot?.scan_status ?? {};
        clocks.value = snapshot?.clocks ?? EMPTY_CLOCKS;
        observedAt.value = snapshot?.observed_at ?? null;
        hasSnapshot.value = !!snapshot;
        hasFullMapSnapshot.value = !!snapshot?.complete;
        unplacedPublishedCount.value = snapshot?.unplaced;
    }

    function syncLayers(map: MapLibreMap) {
        if (!map.getSource('adres-locations') && (!showAdresLocations.value || !hasSnapshot.value)) return;
        const geoJSON = buildGeoJSON(listings.value);

        if (!map.getSource('adres-locations')) {
            map.addSource('adres-locations', {
                type: 'geojson',
                data: geoJSON,
            });

            // Main circles
            map.addLayer({
                id: 'adres-locations-circle',
                type: 'circle',
                source: 'adres-locations',
                layout: { visibility: 'none' },
                paint: {
                    'circle-radius': [
                        'interpolate', ['linear'], ['zoom'],
                        10, 4,
                        14, 8,
                        18, 14,
                    ],
                    'circle-color': [
                        'match', ['get', 'property_type'],
                        'Shop', '#16a34a',
                        'Office', '#2563eb',
                        'Offices', '#2563eb',
                        'Магазин', '#16a34a',
                        'Офис', '#2563eb',
                        'Цех/Склад', '#d97706',
                        'Офис Сграда/Търговски център', '#7c3aed',
                        PURPLE,
                    ],
                    'circle-stroke-color': ['case', ['get','confirmed'], '#38faca', '#fff'],
                    'circle-stroke-width': ['case', ['get','confirmed'], 4, 1.5],
                    'circle-opacity': 0.85,
                },
            });

            // Hover halo
            map.addLayer({
                id: 'adres-locations-halo',
                type: 'circle',
                source: 'adres-locations',
                layout: { visibility: 'none' },
                paint: {
                    'circle-radius': [
                        'interpolate', ['linear'], ['zoom'],
                        10, 8,
                        14, 16,
                        18, 22,
                    ],
                    'circle-color': PURPLE_TRANSLUCENT,
                    'circle-stroke-width': 0,
                    'circle-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.5, 0],
                },
            });

            map.addLayer({
                id: 'adres-locations-count',
                type: 'symbol',
                source: 'adres-locations',
                minzoom: 14,
                filter: ['>', ['get','count'], 1],
                layout: { visibility:'none', 'text-field':['to-string',['get','count']], 'text-size':13,
                    'text-allow-overlap': true, 'text-ignore-placement':true },
                paint: {'text-color':'#fff', 'text-halo-color':'#182c35','text-halo-width':1},
            });

            // Click handler
            map.on('click', 'adres-locations-circle', (e) => {
                const feature = e.features?.[0];
                if (!feature || pickingBuilding(map)) return;
                const offer = listings.value.find(row => row.offer_id === feature.properties.offer_id && (row.source ?? "address") === feature.properties.portal);
                if (offer) pickOffer(offer);
            });

            map.on('mouseenter', 'adres-locations-circle', () => {
                map.getCanvas().style.cursor = 'pointer';
            });
            map.on('mouseleave', 'adres-locations-circle', () => {
                map.getCanvas().style.cursor = '';
            });
        } else {
            const source = map.getSource('adres-locations') as GeoJSONSource | undefined;
            if (source) source.setData(geoJSON);
        }
    }

    const updateVisibility = (map: MapLibreMap) => {
        for (const id of ['adres-locations-circle', 'adres-locations-halo', 'adres-locations-count']) {
            if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', showAdresLocations.value ? 'visible' : 'none');
        }
    };

    watch(filters, () => {
        if (currentMap && showAdresLocations.value && hasSnapshot.value) syncLayers(currentMap);
    });

    function cancelRequests() {
        mapRequest?.abort();
        detailsRequest?.abort();
        unplacedRequest?.abort();
        unplacedRequest = undefined;
        unplacedFailed.value = false;
        mapRequest = undefined;
        detailsRequest = undefined;
        loading.value = false;
        detailsFailed.value = false;
        failed.value = false;
    }

    function clearListings() {
        cancelRequests();
        snapshots.clear();
        unplacedOffers.value = undefined;
        picked.value = undefined;
        inspect();
        applySnapshot();
        if (currentMap) syncLayers(currentMap);
    }

    function handleAccessError(error: unknown) {
        if (error instanceof ListingsRequestError && (error.status === 401 || error.status === 403)) {
            clearListings();
            failed.value = true;
        }
    }

    watch([isAuthenticated, () => userProfile.value?.email], () => {
        clearListings();
        if (currentMap && isAuthenticated.value && showAdresLocations.value) void refresh(currentMap);
    });

    async function refresh(map: MapLibreMap | null, force = false) {
        if (!map || !showAdresLocations.value) return;
        if (currentMap !== map) {
            cancelRequests();
            currentMap = map;
        }
        if (hasSnapshot.value && map.isStyleLoaded() && !map.getSource('adres-locations')) {
            syncLayers(map);
            updateVisibility(map);
        }
        if (mapRequest) return;
        const buying = sale.value;
        const cached = snapshots.get(buying);
        if (buying && !force && !failed.value && cached && Date.now() - cached.loadedAt < SALES_REFRESH_MS) return;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        mapRequest = controller;
        loading.value = true;
        try {
            let snapshot = await AdresLocationsAPI.current(buying, controller.signal);
            if (!buying && !snapshot.observed_at) {
                snapshot = { ...snapshot, offers: await AdresLocationsAPI.getListings(controller.signal), archive: [] };
            }
            if (mapRequest !== controller) return;
            if (buying && !snapshot.complete) snapshot.offers.sort(byNeighborhood);
            const samePublication = cached && Object.keys(snapshot.clocks).every(key =>
                snapshot.clocks[key as Portal] === cached.snapshot.clocks[key as Portal]);
            if (buying && !samePublication) {
                detailsRequest?.abort();
                detailsRequest = undefined;
                unplacedRequest?.abort();
                unplacedRequest = undefined;
                unplacedOffers.value = undefined;
            }
            snapshots.set(buying, { snapshot, loadedAt: Date.now() });
            applySnapshot(snapshot, !!samePublication);
            syncLayers(map);
            updateVisibility(map);
            failed.value = false;
        } catch (error) {
            if (mapRequest !== controller) return;
            handleAccessError(error);
            failed.value = true;
        } finally {
            clearTimeout(timer);
            if (mapRequest === controller) {
                mapRequest = undefined;
                loading.value = false;
            }
        }
    }

    async function loadDetails() {
        if (!sale.value || !showAdresLocations.value || details.value || detailsRequest) return;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        detailsRequest = controller;
        detailsFailed.value = false;
        try {
            const snapshot = await AdresLocationsAPI.current(true, controller.signal, 'full');
            if (detailsRequest !== controller) return;
            details.value = snapshot;
            archived.value = snapshot.archive;
        } catch (error) {
            if (detailsRequest === controller) {
                handleAccessError(error);
                detailsFailed.value = true;
            }
        } finally {
            clearTimeout(timer);
            if (detailsRequest === controller) {
                detailsRequest = undefined;
            }
        }
    }

    async function loadUnplaced() {
        if (!sale.value || !showAdresLocations.value || unplacedReady.value || unplacedRequest) return;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        unplacedRequest = controller;
        unplacedFailed.value = false;
        try {
            const snapshot = await AdresLocationsAPI.current(true, controller.signal, 'unplaced');
            if (unplacedRequest !== controller || hasFullMapSnapshot.value) return;
            const onMap = new Set(all.value.map(offerId));
            unplacedOffers.value = snapshot.offers.filter(o => !hasMapPin(o) && !onMap.has(offerId(o)))
                .sort(byNeighborhood);
        } catch (error) {
            if (unplacedRequest === controller) {
                handleAccessError(error);
                unplacedFailed.value = true;
            }
        } finally {
            clearTimeout(timer);
            if (unplacedRequest === controller) {
                unplacedRequest = undefined;
            }
        }
    }

    async function toggleAdresLocations(map: MapLibreMap | null, buying = false) {
        if (!map) return;
        currentMap = map;
        const switching = sale.value !== buying;
        if (switching || showAdresLocations.value) {
            cancelRequests();
            inspect();
        }
        showAdresLocations.value = switching || !showAdresLocations.value;
        if (switching) {
            sale.value = buying;
            unplacedOffers.value = undefined;
            Object.assign(filters, { source: '', kind: '', maxRent: '', minArea: '' });
            applySnapshot(snapshots.get(buying)?.snapshot);
        }
        if (showAdresLocations.value) syncLayers(map);
        updateVisibility(map);
        if (showAdresLocations.value) await refresh(map);
    }

    return {
        request, currentOffer, inspect, filtered, filters, clocks, scanStatus, kinds, observedAt, unplaced, archive, failed, picked, pickOffer,
        sale, showAdresLocations, listings, matchInventory, loading, hasSnapshot, inventoryCount,
        unplacedCount, unplacedReady, unplacedFailed, loadUnplaced,
        detailsFailed, detailsReady, detailOffers, offerHistories, loadDetails,
        toggleAdresLocations, refresh,
    };
}
