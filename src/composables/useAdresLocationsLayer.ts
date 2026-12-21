import { pickingBuilding } from './buildingPicker';
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import AdresLocationsAPI, { mapOffer, category, matchListings, type Portal, type AddressOffer, type AdresLocation } from '@/api/adresLocations';

import { offerId, type MapPick } from '@/api/mapResults';

const PURPLE = '#7c3aed';
const PURPLE_TRANSLUCENT = 'rgba(124, 58, 237, 0.3)';

export function useAdresLocationsLayer() {
    const showAdresLocations = ref(false);
    const sale = ref(false);
    const all = shallowRef<AddressOffer[]>([]);
    const archived = shallowRef<AddressOffer[]>([]);
    const scanStatus = ref<Partial<Record<Portal, string>>>({});
    const clocks = ref<Record<Portal, string | null>>({ address: null, bgproperties: null, home2u: null, imoti: null, imot: null });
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
    const unplaced = computed(() => filtered.value.filter(o => !mapOffer(o)));
    const request = ref<{source?:Portal; id:number; candidate?:string}>();
    const currentOffer = computed(() => showAdresLocations.value && request.value
        ? filtered.value.find(o=>o.offer_id===request.value!.id && o.source===request.value!.source) : undefined);
    function inspect(offer?:AddressOffer, candidate?:string) {
        request.value = offer ? {source:offer.source, id:offer.offer_id, candidate} : undefined;
    }
    const archive = computed(() => archived.value.filter(matches));
    const possibleMatches = computed(() => matchListings(all.value));
    const observedAt = ref<string | null>(null);
    const failed = ref(false);


    const picked = shallowRef<MapPick>();
    watch([sale, showAdresLocations, filters], () => { picked.value = undefined; });
    const groupId = (o: AdresLocation) => o.resolution?.building_id || o.lng + ',' + o.lat;
    let cachedGeoJSON: GeoJSON.FeatureCollection | null = null;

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
                    url: l.url,
                    property_type: l.property_type ?? '',
                    neighborhood: l.neighborhood ?? '',
                    area_sqm: l.area_sqm ?? null,
                    price_eur: l.price_eur ?? null,
                    price_per_sqm: l.price_per_sqm ?? null,
                    floor: l.floor ?? null,
                    address_text: l.address_text ?? '',
                    geo_source: l.geo_source ?? '',
                    scraped_at: l.scraped_at ?? '',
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

    let latestLoad = 0;
    async function load() {
        const generation = ++latestLoad;
        const snapshot = await AdresLocationsAPI.current(sale.value);
        if (generation !== latestLoad) return;
        scanStatus.value = snapshot?.scan_status ?? {};
        if (snapshot?.observed_at || sale.value) {
            if (JSON.stringify(snapshot.clocks) === JSON.stringify(clocks.value) &&
                JSON.stringify(snapshot.offers) === JSON.stringify(all.value)) return;
            clocks.value = snapshot.clocks;
            archived.value = snapshot.archive;
            all.value = snapshot.offers;
            observedAt.value = snapshot.observed_at;
        } else {
            const fallback = await AdresLocationsAPI.getListings();
            if (generation !== latestLoad) return;
            all.value = fallback;
            archived.value = [];
            observedAt.value = null;
        }
        cachedGeoJSON = buildGeoJSON(listings.value);
    }

    let currentMap: MapLibreMap | null = null;
    watch(filters, () => {
        if (!cachedGeoJSON) return;
        cachedGeoJSON = buildGeoJSON(listings.value);
        const source = currentMap?.getSource('adres-locations') as GeoJSONSource | undefined;
        source?.setData(cachedGeoJSON);
    });

    async function ensureLayers(map: MapLibreMap) {
        currentMap = map;
        await load();
        if (!cachedGeoJSON) return;

        if (!map.getSource('adres-locations')) {
            map.addSource('adres-locations', {
                type: 'geojson',
                data: cachedGeoJSON,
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
            if (source) source.setData(cachedGeoJSON);
        }
    }

    const toggleAdresLocations = async (map: MapLibreMap | null, buying = false) => {
        if (!map) return;
        if (sale.value !== buying) {
            ++latestLoad;
            inspect();
            sale.value = buying;
            all.value = [];
            archived.value = [];
            scanStatus.value = {};
            clocks.value = { address: null, bgproperties: null, home2u: null, imoti: null, imot: null };
            observedAt.value = null;
            Object.assign(filters, { source: '', kind: '', maxRent: '', minArea: '' });
            cachedGeoJSON = buildGeoJSON([]);
            (map.getSource('adres-locations') as GeoJSONSource | undefined)?.setData(cachedGeoJSON);
            showAdresLocations.value = true;
        } else {
            showAdresLocations.value = !showAdresLocations.value;
        }
        try {
            if (showAdresLocations.value) await ensureLayers(map);
            else inspect();
            failed.value = false;
        } catch (e) {
            failed.value = true;

            console.error('[AdresLocations] Failed to load listings:', e);
            return;
        }
        const vis = showAdresLocations.value ? 'visible' : 'none';
        for (const layerId of ['adres-locations-circle', 'adres-locations-halo', 'adres-locations-count']) {
            if (map.getLayer(layerId)) {
                map.setLayoutProperty(layerId, 'visibility', vis);
            }
        }
    };

    const refresh = async (map: MapLibreMap | null) => {
        if (!map) return;
        try {
            await ensureLayers(map);
            failed.value = false;
            if (showAdresLocations.value) {
                for (const id of ['adres-locations-circle', 'adres-locations-halo', 'adres-locations-count']) {
                    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible');
                }
            }
        } catch {
            failed.value = true;
        }
    };

    return {
        request, currentOffer, inspect, filtered, filters, clocks, scanStatus, kinds, possibleMatches, observedAt, unplaced, archive, failed, picked, pickOffer,
        sale, showAdresLocations,
        listings,
        toggleAdresLocations,
        refresh,
    };
}
