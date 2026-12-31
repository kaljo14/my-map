import { offerHit } from './mapHits'
import { businessSelector } from '@/businessSelector'
import { commercialKind, commercialKinds, commercialSearches, isCommercialOffer } from './commercialListings'
import { pickingBuilding } from './buildingPicker';
import { computed, getCurrentScope, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue';
import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl';
import { mapOffer, category, listingMatches, ListingsRequestError, type Portal, type AddressOffer, type AdresLocation } from '@/api/adresLocations';

import { useOfferHistories } from './useOfferHistories';
import { fetchMarketPage, priceRows, marketFilters, defaults, type MarketPage } from '@/api/monitor';
import { applyMarketCursor, mergeMarketPage, mergeOffers } from '@/api/marketPagination';
import { offerId, type MapPick } from '@/api/mapResults';
import { accountId, isAuthenticated } from '@/services/auth';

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
    const pickingDistrict = ref(false);
    const tab = ref<'inventory' | 'map' | 'unplaced' | 'archive' | 'changes'>(businessSelector ? 'inventory' : 'map');
    const search = ref('');
    const browsing = ref(businessSelector);
    const sale = ref(false);
    const oblast = ref(false);
    const settlements = shallowRef<NonNullable<MarketPage['areas']>>([]);
    let facets: AbortController | undefined;
    let cityCamera: { center: [number, number]; zoom: number } | undefined;
    const all = shallowRef<AddressOffer[]>([]);
    const scanStatus = ref<Partial<Record<Portal, string>>>({});
    const clocks = ref<Partial<Record<Portal, string | null>>>(EMPTY_CLOCKS);
    const filters = reactive({ source: '', kind: '', district: '', settlement: '', maxRent: '' as number | '', minArea: '' as number | '', maxArea: '' as number | '' });
    const filtered = computed(() => all.value);
    const listings = computed(() => all.value.map(mapOffer).filter((o): o is AdresLocation => !!o));
    const extra = shallowRef<Partial<Record<ExtraView, MarketPage>>>({});
    // The API sees the raw coordinates. Cards suppressed by our district
    // polygon check still need to be reachable from the loaded viewport.
    const hiddenPins = computed(() => all.value.filter(o => o.hiddenPin && !mapOffer(o)));
    const unplaced = computed(() => {
        const query = districtSearch.value.trim().toLowerCase();
        const hidden = hiddenPins.value.filter(o => listingMatches(o, query));
        return mergeOffers(hidden, extra.value['no-pin']?.offers ?? []);
    });
    const archive = computed(() => extra.value.archive?.offers ?? []);
    const changes = computed(() => priceRows(extra.value.activity));
    const minimumCut = ref('');
    const districtSearch = ref('');
    const marketKinds = shallowRef<Partial<Record<'sale' | 'rent', string[]>>>({});
    const kinds = computed(() => {
        const available = marketKinds.value[sale.value ? 'sale' : 'rent'];
        if (businessSelector) return commercialKinds(available, filters.kind);
        return oblast.value ? ['Houses', 'Land'] : [...new Set([...(available ?? []), ...all.value.map(category)])].sort();
    });
    const marketAreas = shallowRef<Partial<Record<'sale' | 'rent', string[]>>>({});
    const districts = computed(() => marketAreas.value[sale.value ? 'sale' : 'rent'] ?? []);
    const loadingKinds = new Set<string>();
    async function loadSettlements() {
        if (businessSelector) return;
        facets?.abort();
        const controller = new AbortController();
        facets = controller;
        try {
            const result = await fetchMarketPage(true, 'facets', new URLSearchParams({ region: 'oblast' }),
                AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]));
            if (facets === controller) settlements.value = result.areas ?? [];
        } catch (error) {
            if (facets === controller) handleAccessError(error);
        } finally {
            if (facets === controller) facets = undefined;
        }
    }
    async function loadKinds() {
        if (oblast.value) return;
        const buying = sale.value;
        const market = buying ? 'sale' : 'rent';
        if (marketKinds.value[market] || loadingKinds.has(market)) return;
        loadingKinds.add(market);
        try {
            const result = await fetchMarketPage(buying, 'facets', new URLSearchParams(), AbortSignal.timeout(8000));
            marketKinds.value = { ...marketKinds.value, [market]: (result.types ?? []).map(property_type => category({property_type})) };
            marketAreas.value = { ...marketAreas.value, [market]: (result.areas ?? []).map(a => a.neighborhood) };
        } catch (error) {
            handleAccessError(error);
        } finally {
            loadingKinds.delete(market);
        }
    }
    const unplacedCount = computed(() => snapshot.value?.unplaced);
    const inventoryCount = computed(() => snapshot.value?.active ?? 0);
    const matchInventory = computed(() => [...all.value, ...(extra.value['no-pin']?.offers ?? [])]);
    const request = shallowRef<{source?:Portal; id:number; candidate?:string; saleOffer?:AddressOffer}>();
    const selectedKind = computed(() => businessSelector ? commercialKind(filters.kind) : filters.kind);
    const inScope = (offer: AddressOffer) => !businessSelector || isCommercialOffer(offer, selectedKind.value);
    const currentOffer = computed(() => showAdresLocations.value && request.value
        ? request.value.saleOffer ?? filtered.value.find(o=>o.offer_id===request.value!.id && o.source===request.value!.source) : undefined);
    function inspect(offer?:AddressOffer, candidate?:string) {
        request.value = offer && inScope(offer) ? {source:offer.source, id:offer.offer_id, candidate, saleOffer:sale.value ? offer : undefined} : undefined;
    }
    const observedAt = ref<string | null>(null);
    const failed = ref(false);
    const loading = ref(false);
    const hasSnapshot = ref(false);
    const snapshot = shallowRef<MarketPage>();
    const publication = computed(() => snapshot.value?.version);
    const { offerHistories, historyLoading, historyError, loadHistory, cancelHistory, clearHistory } =
        useOfferHistories(sale, handleAccessError, oblast);
    type ExtraView = 'inventory' | 'archive' | 'activity' | 'no-pin';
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
        if (!inScope(offer)) return;
        const id = groupId(offer);
        picked.value = {
            center: [offer.lng, offer.lat],
            ids: new Set([offerId(offer), ...listings.value.filter(o => groupId(o) === id).map(offerId)]),
        };
    }

    const snapshots = new Map<string, { snapshot: MarketPage; loadedAt: number }>();
    let mapRequest: AbortController | undefined;
    let extraRequest: AbortController | undefined;
    let currentMap: MapLibreMap | null = null;
    let waitingForStyle: MapLibreMap | undefined;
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

    function canAddLayers(map: MapLibreMap) {
        // MapLibre exposes the style once layers can be registered.
        // isStyleLoaded() can still be false while other sources fetch tiles.
        return map.isStyleLoaded() || !!map.getStyle?.();
    }

    function stopWaitingForStyle() {
        waitingForStyle?.off('style.load', renderWhenReady);
        waitingForStyle?.off('load', renderWhenReady);
        waitingForStyle?.off('idle', renderWhenReady);
        waitingForStyle = undefined;
    }

    function renderWhenReady() {
        const map = waitingForStyle;
        if (!map || !canAddLayers(map)) return;
        stopWaitingForStyle();
        if (map !== currentMap || !showAdresLocations.value || !hasSnapshot.value) return;
        // Read the latest snapshot. An earlier viewport may have completed
        // while the first set of tiles was still loading.
        syncLayers(map);
        updateVisibility(map);
    }

    function syncLayers(map: MapLibreMap) {
        if (!map.getSource('adres-locations')) {
            if (!showAdresLocations.value || !hasSnapshot.value) {
                stopWaitingForStyle();
                return;
            }
            if (!canAddLayers(map)) {
                if (waitingForStyle !== map) {
                    stopWaitingForStyle();
                    waitingForStyle = map;
                    map.on('style.load', renderWhenReady);
                    map.on('load', renderWhenReady);
                    map.on('idle', renderWhenReady);
                }
                return;
            }
        }
        stopWaitingForStyle();
        const geoJSON = buildGeoJSON(listings.value);
        // A pending glyph request stalls its entire MapLibre source tile,
        // including circle layers using that source. Isolate the labels.
        const counts: GeoJSON.FeatureCollection = {
            type: 'FeatureCollection',
            features: geoJSON.features.flatMap(({ geometry, properties }) => {
                if (!properties || (!properties.aggregate && !(properties.count > 1))) return [];
                return [{ type: 'Feature', geometry, properties: {
                    count: properties.count, aggregate: !!properties.aggregate,
                } }];
            }),
        };

        if (!map.getSource('adres-locations')) {
            map.addSource('adres-location-counts', { type: 'geojson', data: counts });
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
                source: 'adres-location-counts',
                filter: ['any', ['==', ['get', 'aggregate'], true], ['>', ['get','count'], 1]],
                layout: { visibility:'none', 'text-font':['Noto Sans Bold'], 'text-field':['to-string',['get','count']], 'text-size':13,
                    'text-allow-overlap': true, 'text-ignore-placement':true },
                paint: {'text-color':'#fff', 'text-halo-color':'#182c35','text-halo-width':1},
            });

        } else {
            map.getSource<GeoJSONSource>('adres-location-counts')?.setData(counts);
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
    function invalidateExtra(view: ExtraView) {
        if (extraLoading.value === view) {
            extraRequest?.abort();
            extraRequest = undefined;
            extraLoading.value = undefined;
        }
        if (extraFailed.value === view) extraFailed.value = undefined;
        extra.value = { ...extra.value, [view]: undefined };
    }
    watch(minimumCut, () => invalidateExtra('activity'));
    watch(districtSearch, () => { invalidateExtra('no-pin'); invalidateExtra('inventory'); });
    function clearExtraPages() {
        extraRequest?.abort();
        extraRequest = undefined;
        extraLoading.value = undefined;
        extraFailed.value = undefined;
        extra.value = {};
    }
    watch(filters, () => {
        // Never show pins, cursors or an inspected offer from a previous
        // commercial search under the newly selected criteria.
        if (businessSelector) clearListings();
        else clearExtraPages();
        scheduleViewport();
    }, { flush: businessSelector ? 'sync' : 'pre' });

    function cancelRequests() {
        stopWaitingForStyle();
        facets?.abort();
        facets = undefined;
        clearTimeout(viewportTimer);
        mapRequest?.abort();
        extraRequest?.abort();
        cancelHistory();
        mapRequest = undefined;
        extraRequest = undefined;
        extraLoading.value = undefined;
        extraFailed.value = undefined;
        loading.value = false;
        failed.value = false;
    }

    // Delegated map listeners survive style changes, unlike the source.
    // Bind exactly once per map and detach even when the style is gone.
    const circle = 'adres-locations-circle';
    function selectListing(e: MapLayerMouseEvent) {
        const map = e.target;
        const feature = e.features?.[0];
        if (!feature || pickingDistrict.value || pickingBuilding(map)) return;
        if (feature.properties.aggregate) {
            const point = feature.geometry;
            if (point.type === 'Point') offerHit(map, e, 99, '+', () => map.easeTo({ center: [point.coordinates[0]!, point.coordinates[1]!], zoom: map.getZoom() + 2 }));
            return;
        }
        const offer = listings.value.find(row => row.offer_id === feature.properties.offer_id && (row.source ?? "address") === feature.properties.portal);
        if (offer) offerHit(map, e, 99, offer.property_type || String(offer.offer_id), () => pickOffer(offer));
    }
    function enterListing(e: MapLayerMouseEvent) { e.target.getCanvas().style.cursor = 'pointer'; }
    function leaveListing(e: MapLayerMouseEvent) { e.target.getCanvas().style.cursor = ''; }
    function detachMap() {
        currentMap?.off('moveend', scheduleViewport);
        currentMap?.off('style.load', scheduleViewport);
        currentMap?.off('click', circle, selectListing);
        currentMap?.off('mouseenter', circle, enterListing);
        currentMap?.off('mouseleave', circle, leaveListing);
        currentMap = null;
        cancelRequests();
    }
    if (getCurrentScope()) onScopeDispose(detachMap);

    function clearListings() {
        cancelRequests();
        snapshots.clear();
        extra.value = {};
        clearHistory();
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

    watch([isAuthenticated, accountId], () => {
        clearListings();
        if (currentMap && isAuthenticated.value && showAdresLocations.value) void refresh(currentMap);
    });

    function queryFilters() {
        const kind = selectedKind.value;
        const params = marketFilters({
            ...defaults(), source: filters.source, type: kind, district: oblast.value ? '' : filters.district,
            max: String(filters.maxRent), min: String(filters.minArea),
            max_area: businessSelector ? String(filters.maxArea) : '',
        });
        if (businessSelector) {
            if (!kind) params.set('searches', commercialSearches);
        } else if (oblast.value) {
            params.set('region', 'oblast');
            if (filters.settlement) params.set('settlement', filters.settlement);
        }
        return params;
    }

    function checkScope(page: MarketPage) {
        if (businessSelector && !page.offers.every(inScope)) throw Error('Unexpected non-matching commercial listing');
    }

    async function refresh(map: MapLibreMap | null, force = false) {
        if (currentMap !== map) {
            detachMap();
            currentMap = map;
            currentMap?.on('moveend', scheduleViewport);
            currentMap?.on('style.load', scheduleViewport);
            currentMap?.on('click', circle, selectListing);
            currentMap?.on('mouseenter', circle, enterListing);
            currentMap?.on('mouseleave', circle, leaveListing);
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
        if (!oblast.value && map.getZoom() < 13) params.set('cluster', '1');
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
            checkScope(next);
            if (snapshot.value?.version !== next.version) {
                // A cached viewport must not resurrect data from an older publication.
                for (const [k, item] of snapshots) {
                    if (k.startsWith(String(sale.value) + ':') && item.snapshot.version !== next.version) snapshots.delete(k);
                }
                if (request.value?.saleOffer) inspect();
                clearExtraPages();
                clearHistory();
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
        applyMarketCursor(params, previous.next_offer);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        mapRequest = controller;
        loading.value = true;
        try {
            const next = await fetchMarketPage(sale.value, 'viewport', params, controller.signal);
            if (controller.signal.aborted || mapRequest !== controller || snapshot.value !== previous) return;
            checkScope(next);
            if (previous.version !== next.version) {
                await refresh(map, true);
                return;
            }
            applySnapshot(mergeMarketPage(previous, next, 'offers'));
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
        if (view === 'activity') {
            params.set('kind', minimumCut.value ? 'cut' : 'price_changes');
            if (Number(minimumCut.value) > 0) params.set('percent', minimumCut.value);
        }
        if ((view === 'no-pin' || view === 'inventory') && districtSearch.value) params.set('query', districtSearch.value);
        if (more) applyMarketCursor(params, previous?.next_event ?? previous?.next_offer);
        try {
            const next = await fetchMarketPage(sale.value, view, params, controller.signal);
            if (controller.signal.aborted || extraRequest !== controller) return;
            checkScope(next);
            if (previous && previous.version !== next.version) {
                extra.value = { ...extra.value, [view]: undefined };
                extraLoading.value = undefined;
                await loadExtra(view);
                return;
            }
            const page = mergeMarketPage(more ? previous : undefined, next, 'offers-and-events');
            extra.value = { ...extra.value, [view]: page };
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

    async function setRegion(regional: boolean) {
        if (businessSelector) return;
        if (sale.value && regional !== oblast.value) await toggleAdresLocations(currentMap, true, regional);
    }

    async function toggleAdresLocations(map: MapLibreMap | null, buying = false, regional = buying && oblast.value, initialFilters?: Partial<typeof filters>) {
        if (!map) return;
        if (businessSelector) regional = false;
        const switching = sale.value !== buying || oblast.value !== regional;
        if (switching || showAdresLocations.value) {
            cancelRequests();
            inspect();
        }
        showAdresLocations.value = switching || !showAdresLocations.value;
        if (switching) {
            sale.value = buying;
            browsing.value = businessSelector || buying;
            if (businessSelector) tab.value = 'inventory';
            if (regional !== oblast.value) {
                oblast.value = regional;
                settlements.value = [];
                if (regional) {
                    cityCamera = { center: map.getCenter().toArray(), zoom: map.getZoom() };
                    map.fitBounds([[22.4, 42], [24.5, 43.3]], { padding: 30, duration: 0 });
                } else if (cityCamera) {
                    map.jumpTo(cityCamera);
                    cityCamera = undefined;
                }
            }
            minimumCut.value = '';
            districtSearch.value = '';
            extra.value = {};
            clearHistory();
            Object.assign(filters, { source: '', kind: '', district: businessSelector ? filters.district : '', maxRent: '', minArea: '', maxArea: '', settlement: '' });
            applySnapshot();
            syncLayers(map);
            picked.value = undefined;
        }
        if (showAdresLocations.value) {
            if (businessSelector && initialFilters) {
                Object.assign(filters, initialFilters, { kind: commercialKind(initialFilters.kind ?? ''), settlement: '' });
            }
            const viewport = refresh(map);
            if (oblast.value) void loadSettlements();
            await viewport;
        }
        updateVisibility(map);
    }

    return {
        tab, search, browsing, request, currentOffer, inspect, filtered, filters, clocks, scanStatus, kinds, pickingDistrict, districts, loadKinds, observedAt,
        unplaced, hiddenPins, publication, archive, changes, minimumCut, districtSearch, failed, picked, pickOffer, clusters,
        sale, showAdresLocations, listings, matchInventory, loading, hasSnapshot, inventoryCount,
        unplacedCount, extra, extraLoading, extraFailed, loadExtra, offerHistories, historyError, historyLoading, loadHistory,
        morePins, hasMorePins: computed(() => !!snapshot.value?.next_offer),
        toggleAdresLocations, refresh, setRegion, oblast, settlements, loadSettlements,
    };
}
