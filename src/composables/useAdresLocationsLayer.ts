import { pickingBuilding } from './buildingPicker';
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { mapOffer, category, ListingsRequestError, type Portal, type AddressOffer, type AdresLocation, type RentPoint } from '@/api/adresLocations';

import { fetchMarketPage, key, marketFilters, defaults, type MarketPage } from '@/api/monitor';
import { offerId, type MapPick } from '@/api/mapResults';
import { isAuthenticated, userProfile } from '@/services/auth';

const PURPLE = '#7c3aed';
const PURPLE_TRANSLUCENT = 'rgba(124, 58, 237, 0.3)';
const EMPTY_CLOCKS = { address: null, bgproperties: null, home2u: null, imoti: null, imot: null };
const REFRESH_MS = 180_000;
const REQUEST_TIMEOUT_MS = 8_000;

function listingRadius(radius: number): ExpressionSpecification {
    return [
        'case',
        ['>=', ['get', 'count'], 1000], 25,
        ['>=', ['get', 'count'], 100], 21,
        ['any', ['==', ['get', 'aggregate'], true], ['>', ['get', 'count'], 1]], 17,
        radius,
    ];
}

export function useAdresLocationsLayer() {
    const showAdresLocations = ref(false);
    const sale = ref(false);
    const all = shallowRef<AddressOffer[]>([]);
    const scanStatus = ref<Partial<Record<Portal, string>>>({});
    const clocks = ref<Partial<Record<Portal, string | null>>>(EMPTY_CLOCKS);
    const filters = reactive({ source: '', kind: '', maxRent: '' as number | '', minArea: '' as number | '' });
    const filtered = computed(() => all.value);
    const listings = computed(() => all.value.map(mapOffer).filter((o): o is AdresLocation => !!o));
    const extra = shallowRef<Partial<Record<ExtraView, MarketPage>>>({});
    const unplaced = computed(() => extra.value['no-pin']?.offers ?? []);
    const archive = computed(() => extra.value.archive?.offers ?? []);
    const changes = computed(() => {
        const activity = extra.value.activity;
        const offers = new Map(activity?.offers.map(o => [key(o), o]));
        const seen = new Set<string>();
        return activity?.events.flatMap(event => {
            const id = key(event);
            const offer = offers.get(id);
            if (!offer || seen.has(id) || !event.before || !event.after) return [];
            seen.add(id);
            const point = (fields: typeof event.before) => ({
                ...fields, observed_at: event.at, price_eur: Number(fields?.price_eur) || null,
                area_sqm: Number(fields?.area_sqm) || null, price_per_sqm: null, baseline: false,
            }) as RentPoint;
            return [{ ...offer, history: [point(event.after), point(event.before)] }];
        }) ?? [];
    });
    const marketKinds = shallowRef<Partial<Record<'sale' | 'rent', string[]>>>({});
    const kinds = computed(() => [...new Set([...(marketKinds.value[sale.value ? 'sale' : 'rent'] ?? []), ...all.value.map(category)])].sort());
    let loadingKinds = false;
    async function loadKinds() {
        const buying = sale.value;
        const market = buying ? 'sale' : 'rent';
        if (marketKinds.value[market] || loadingKinds) return;
        loadingKinds = true;
        try {
            const result = await fetchMarketPage(buying, 'facets', new URLSearchParams(), AbortSignal.timeout(8000));
            marketKinds.value = { ...marketKinds.value, [market]: result.types ?? [] };
        } catch (error) {
            handleAccessError(error);
        } finally {
            loadingKinds = false;
        }
    }
    const unplacedCount = computed(() => snapshot.value?.unplaced);
    const inventoryCount = computed(() => snapshot.value?.active ?? 0);
    const matchInventory = computed(() => [...all.value, ...unplaced.value]);
    const request = ref<{source?:Portal; id:number; candidate?:string}>();
    const currentOffer = computed(() => showAdresLocations.value && request.value
        ? filtered.value.find(o=>o.offer_id===request.value!.id && o.source===request.value!.source) : undefined);
    function inspect(offer?:AddressOffer, candidate?:string) {
        request.value = offer ? {source:offer.source, id:offer.offer_id, candidate} : undefined;
    }
    const observedAt = ref<string | null>(null);
    const failed = ref(false);
    const loading = ref(false);
    const hasSnapshot = ref(false);
    const snapshot = shallowRef<MarketPage>();
    const offerHistories = shallowRef(new Map<string, RentPoint[]>());
    const historyError = ref('');
    const historyLoading = ref('');
    type ExtraView = 'archive' | 'activity' | 'no-pin';
    const extraFailed = ref<ExtraView>();
    const extraLoading = ref<ExtraView>();
    const clusters = computed(() => snapshot.value?.clusters ?? []);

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
            features: [...markers.map(l => ({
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
            })), ...clusters.value.map(cluster => ({
                type: 'Feature' as const,
                geometry: { type: 'Point' as const, coordinates: [cluster.lng, cluster.lat] },
                properties: { count: cluster.count, aggregate: true },
            }))],
        };
    }

    function pickOffer(offer: AdresLocation) {
        const id = groupId(offer);
        picked.value = {
            center: [offer.lng, offer.lat],
            ids: new Set(listings.value.filter(o => groupId(o) === id).map(offerId)),
        };
    }

    const snapshots = new Map<string, { snapshot: MarketPage; loadedAt: number }>();
    let mapRequest: AbortController | undefined;
    let extraRequest: AbortController | undefined;
    let historyRequest: AbortController | undefined;
    let currentMap: MapLibreMap | null = null;
    let viewportTimer: ReturnType<typeof setTimeout>;
    let viewportQuery: URLSearchParams | undefined;
    let lastQuery = '';

    function applySnapshot(next?: MarketPage) {
        snapshot.value = next;
        all.value = next?.offers ?? [];
        scanStatus.value = next?.scan_status ?? {};
        clocks.value = next?.clocks ?? EMPTY_CLOCKS;
        observedAt.value = next?.observed_at ?? null;
        hasSnapshot.value = !!next;
    }

    function syncLayers(map: MapLibreMap) {
        if (!map.isStyleLoaded() && !map.getSource('adres-locations')) return;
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
                        10, listingRadius(4),
                        14, listingRadius(8),
                        18, listingRadius(14),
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
                    'circle-stroke-color': ['case', ['boolean', ['get', 'confirmed'], false], '#38faca', '#fff'],
                    'circle-stroke-width': ['case', ['boolean', ['get', 'confirmed'], false], 4, 1.5],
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
                filter: ['any', ['==', ['get', 'aggregate'], true], ['>', ['get','count'], 1]],
                layout: { visibility:'none', 'text-field':['to-string',['get','count']], 'text-size':13,
                    'text-allow-overlap': true, 'text-ignore-placement':true },
                paint: {'text-color':'#fff', 'text-halo-color':'#182c35','text-halo-width':1},
            });

            // Click handler
            map.on('click', 'adres-locations-circle', (e) => {
                const feature = e.features?.[0];
                if (!feature || pickingBuilding(map)) return;
                if (feature.properties.aggregate) {
                    const point = feature.geometry;
                    if (point.type === 'Point') map.easeTo({ center: [point.coordinates[0]!, point.coordinates[1]!], zoom: map.getZoom() + 2 });
                    return;
                }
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

    function scheduleViewport() {
        clearTimeout(viewportTimer);
        viewportTimer = setTimeout(() => { void refresh(currentMap); }, 180);
    }
    watch(filters, () => {
        extraRequest?.abort();
        extraRequest = undefined;
        extraLoading.value = undefined;
        extra.value = {};
        scheduleViewport();
    });

    function cancelRequests() {
        clearTimeout(viewportTimer);
        mapRequest?.abort();
        extraRequest?.abort();
        historyRequest?.abort();
        mapRequest = undefined;
        extraRequest = undefined;
        historyRequest = undefined;
        historyLoading.value = '';
        extraLoading.value = undefined;
        extraFailed.value = undefined;
        loading.value = false;
        failed.value = false;
    }

    function clearListings() {
        cancelRequests();
        snapshots.clear();
        extra.value = {};
        offerHistories.value = new Map();
        historyError.value = '';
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

    function queryFilters() {
        return marketFilters({
            ...defaults(), source: filters.source, type: filters.kind,
            max: String(filters.maxRent), min: String(filters.minArea),
        });
    }

    async function refresh(map: MapLibreMap | null, force = false) {
        if (currentMap !== map) {
            currentMap?.off('moveend', scheduleViewport);
            currentMap?.off('style.load', scheduleViewport);
            cancelRequests();
            currentMap = map;
            currentMap?.on('moveend', scheduleViewport);
            currentMap?.on('style.load', scheduleViewport);
        }
        if (!map || !showAdresLocations.value) return;
        const b = map.getBounds();
        const params = queryFilters();
        const west = Math.max(-180, b.getWest());
        const south = Math.max(-90, b.getSouth());
        const east = Math.min(180, b.getEast());
        const north = Math.min(90, b.getNorth());
        if (west >= east || south >= north) return;
        params.set('bounds', [west, south, east, north].map((n, i) =>
            ((i < 2 ? Math.floor : Math.ceil)(n * 1000) / 1000).toFixed(3)).join(','));
        if (map.getZoom() < 13) params.set('cluster', '1');
        if (map.getZoom() >= 17) params.set('pins', '1');
        viewportQuery = params;
        const cacheKey = String(sale.value) + ':' + params;
        const cached = snapshots.get(cacheKey);
        if (!force && lastQuery === cacheKey && mapRequest) return;
        mapRequest?.abort();
        lastQuery = cacheKey;
        if (!force && cached && Date.now() - cached.loadedAt < REFRESH_MS) {
            mapRequest = undefined;
            loading.value = false;
            failed.value = false;
            applySnapshot(cached.snapshot);
            syncLayers(map);
            updateVisibility(map);
            return;
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        mapRequest = controller;
        loading.value = true;
        try {
            const next = await fetchMarketPage(sale.value, 'viewport', params, controller.signal);
            if (mapRequest !== controller || controller.signal.aborted) return;
            if (snapshot.value?.version !== next.version) {
                extra.value = {};
                offerHistories.value = new Map();
            }
            if (snapshots.size >= 24) snapshots.delete(snapshots.keys().next().value!);
            snapshots.set(cacheKey, { snapshot: next, loadedAt: Date.now() });
            applySnapshot(next);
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

    async function morePins() {
        const map = currentMap;
        const previous = snapshot.value;
        if (!map || !previous?.next_offer || !viewportQuery || mapRequest) return;
        const params = new URLSearchParams(viewportQuery);
        for (const [k,v] of Object.entries(previous.next_offer)) params.set(k,v);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        mapRequest = controller;
        loading.value = true;
        try {
            const next = await fetchMarketPage(sale.value, 'viewport', params, controller.signal);
            if (controller.signal.aborted || mapRequest !== controller || snapshot.value !== previous) return;
            if (previous.version !== next.version) {
                await refresh(map, true);
                return;
            }
            next.offers = [...new Map([...previous.offers, ...next.offers].map(o => [key(o),o])).values()];
            applySnapshot(next);
            syncLayers(map);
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

    async function loadExtra(view: ExtraView, more = false) {
        if (!showAdresLocations.value || extraLoading.value === view) return;
        const previous = extra.value[view];
        if (previous && !more) return;
        extraRequest?.abort();
        const controller = new AbortController();
        extraRequest = controller;
        extraLoading.value = view;
        extraFailed.value = undefined;
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        const params = queryFilters();
        if (view === 'activity') params.set('kind', 'price_changes');
        const cursor = previous?.next_event ?? previous?.next_offer;
        if (more && cursor) for (const [k,v] of Object.entries(cursor)) params.set(k,v);
        try {
            const next = await fetchMarketPage(sale.value, view, params, controller.signal);
            if (controller.signal.aborted || extraRequest !== controller) return;
            if (previous && previous.version !== next.version) {
                extra.value = { ...extra.value, [view]: undefined };
                extraLoading.value = undefined;
                await loadExtra(view);
                return;
            }
            if (previous && more) {
                next.offers = [...new Map([...previous.offers, ...next.offers].map(o => [key(o),o])).values()];
                next.events = [...previous.events, ...next.events];
            }
            extra.value = { ...extra.value, [view]: next };
        } catch (error) {
            if (extraRequest !== controller) return;
            handleAccessError(error);
            extraFailed.value = view;
        } finally {
            clearTimeout(timer);
            if (extraRequest === controller) {
                extraRequest = undefined;
                extraLoading.value = undefined;
            }
        }
    }

    async function loadHistory(offer: AddressOffer) {
        const id = offerId(offer);
        if (offerHistories.value.has(id) || historyLoading.value === id) return;
        historyRequest?.abort();
        const controller = new AbortController();
        historyRequest = controller;
        historyLoading.value = id;
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        historyError.value = '';
        try {
            const next = await fetchMarketPage(sale.value, 'detail', new URLSearchParams({
                offer_source: offer.source ?? 'address', offer: String(offer.offer_id),
            }), controller.signal);
            if (historyRequest === controller && !controller.signal.aborted) {
                offerHistories.value = new Map(offerHistories.value).set(id, next.offers[0]?.history ?? []);
            }
        } catch (error) {
            if (historyRequest === controller) {
                handleAccessError(error);
                historyError.value = id;
            }
        } finally {
            clearTimeout(timer);
            if (historyRequest === controller) {
                historyRequest = undefined;
                historyLoading.value = '';
            }
        }
    }

    async function toggleAdresLocations(map: MapLibreMap | null, buying = false) {
        if (!map) return;
        const switching = sale.value !== buying;
        if (switching || showAdresLocations.value) {
            cancelRequests();
            inspect();
        }
        showAdresLocations.value = switching || !showAdresLocations.value;
        if (switching) {
            sale.value = buying;
            extra.value = {};
            offerHistories.value = new Map();
            Object.assign(filters, { source: '', kind: '', maxRent: '', minArea: '' });
            applySnapshot();
            picked.value = undefined;
        }
        if (showAdresLocations.value) await refresh(map);
        updateVisibility(map);
    }

    return {
        request, currentOffer, inspect, filtered, filters, clocks, scanStatus, kinds, loadKinds, observedAt,
        unplaced, archive, changes, failed, picked, pickOffer, clusters,
        sale, showAdresLocations, listings, matchInventory, loading, hasSnapshot, inventoryCount,
        unplacedCount, extra, extraLoading, extraFailed, loadExtra, offerHistories, historyError, historyLoading, loadHistory,
        morePins, hasMorePins: computed(() => !!snapshot.value?.next_offer),
        toggleAdresLocations, refresh,
    };
}
