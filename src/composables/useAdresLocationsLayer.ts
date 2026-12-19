import { pickingBuilding } from './buildingPicker';
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import maplibregl, { type Map as MapLibreMap } from 'maplibre-gl';
import AdresLocationsAPI, { offerImage, locationLabel, mapOffer, areaLabel, category, matchListings, portalName, rentLabel, type Portal, addressLink, rentChange, sofiaDate, type AddressOffer, type AdresLocation } from '@/api/adresLocations';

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
        activePopup?.remove();
        request.value = offer ? {source:offer.source, id:offer.offer_id, candidate} : undefined;
    }
    const archive = computed(() => archived.value.filter(matches));
    const possibleMatches = computed(() => matchListings(all.value));
    const observedAt = ref<string | null>(null);
    const failed = ref(false);


    let activePopup: maplibregl.Popup | null = null;
    let cachedGeoJSON: GeoJSON.FeatureCollection | null = null;

    function buildGeoJSON(data: AdresLocation[]): GeoJSON.FeatureCollection {
        const groups = new Map<string, number>();
        for (const { resolution } of data) {
            if (resolution?.building_id) groups.set(resolution.building_id, 1 + (groups.get(resolution.building_id) ?? 0));
        }
        const seen = new Set<string>();
        const markers = data.filter(o => {
            const id = o.resolution?.building_id;
            if (!id) return true;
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
                    count: groups.get(l.resolution?.building_id ?? "") ?? 0,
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

    function formatFloor(floor: number | null): string {
        if (floor === null || floor === undefined) return '';
        if (floor === 0) return 'Ground floor';
        if (floor === -1) return 'Basement';
        return `Floor ${floor}`;
    }

    function openOffer(map: MapLibreMap, offer: AdresLocation) {
        const content = document.createElement('div');
        content.style.cssText = 'min-width:215px;color:#18181b;padding:6px;line-height:1.6;font:14px/1.65 system-ui';
        function line(text: string, style = '') {
            const row = document.createElement('div');
            row.textContent = text;
            row.style.cssText = style;
            content.append(row);
        }
        line([offer.property_type, offer.neighborhood].filter(Boolean).join(' · '), 'font-weight:700;font-size:16px');
        const src = offerImage(offer);
        if (src) {
            const photo = document.createElement('img');
            photo.alt = '';
            photo.referrerPolicy = 'no-referrer';
            photo.style.cssText = 'width:100%;height:130px;object-fit:cover;border-radius:6px;margin:6px 0';
            photo.onerror = () => photo.remove();
            photo.src = src;
            content.append(photo);
        }
        line(rentLabel(offer, sale.value), 'font-weight:650');
        line([areaLabel(offer), offer.price_per_sqm && '€' + offer.price_per_sqm.toFixed(2) + '/m²',
            formatFloor(offer.floor ?? null)].filter(Boolean).join(' · '));
        if (offer.vat && offer.vat !== 'unknown') line('VAT ' + offer.vat);
        const change = rentChange(offer);
        if (change) {
            line(change.label + ' from €' + change.previous.price_eur?.toLocaleString() + (sale.value ? '' : '/mo'), 'font-weight:600');
            line('Previous observation · ' + sofiaDate(change.previous.observed_at), 'color:#666;font-size:12px');
            if (change.areaChanged) line('Area changed from ' + change.previous.area_sqm + ' m²');
        }
        if (offer.address_text) line(offer.address_text);
        line(offer.resolution ? locationLabel(offer.resolution) : 'Approximate location', 'color:#666;font-size:12px');
        if (offer.resolution && offer.resolution.status !== 'land') {
            const button = document.createElement('button');
            button.textContent = offer.resolution.building_id ? 'Open cadastral property' : 'Review on cadastre';
            button.style.cssText = 'display:block;color:#096765;font-weight:600;cursor:pointer;margin:6px 0';
            button.onclick = () => inspect(offer);
            content.append(button);
            if (offer.resolution.building_id) {
                for (const other of listings.value) {
                    if (other.resolution?.building_id !== offer.resolution.building_id ||
                        (other.source === offer.source && other.offer_id === offer.offer_id)) continue;
                    const more = button.cloneNode() as HTMLButtonElement;
                    more.textContent = portalName(other.source) + ' #' + other.offer_id + ' · ' + rentLabel(other, sale.value);
                    more.onclick = () => inspect(other);
                    content.append(more);
                }
            }
        }
        if (offer.missing_count) line('Missing from latest scan');
        const href = addressLink(offer.url);
        if (href) {
            const link = document.createElement('a');
            link.href = href;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.style.cssText = 'color:#6d28d9;font-weight:600';
            link.textContent = 'View on ' + portalName(offer.source) + ' →';
            content.append(link);
        }
        activePopup?.remove();
        activePopup = new maplibregl.Popup({ offset: 12, maxWidth: '340px' })
            .setLngLat([offer.lng, offer.lat]).setDOMContent(content).addTo(map);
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
        activePopup?.remove();
        cachedGeoJSON = buildGeoJSON(listings.value);
    }

    let currentMap: MapLibreMap | null = null;
    watch(filters, () => {
        activePopup?.remove();
        if (!cachedGeoJSON) return;
        cachedGeoJSON = buildGeoJSON(listings.value);
        const source = currentMap?.getSource('adres-locations') as maplibregl.GeoJSONSource | undefined;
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
                filter: ['==', ['get','confirmed'], true],
                layout: { visibility:'none', 'text-field':['to-string',['get','count']], 'text-size':13,
                    'text-allow-overlap': true, 'text-ignore-placement':true },
                paint: {'text-color':'#fff', 'text-halo-color':'#182c35','text-halo-width':1},
            });

            // Click handler
            map.on('click', 'adres-locations-circle', (e) => {
                const feature = e.features?.[0];
                if (!feature || pickingBuilding(map)) return;
                const offer = listings.value.find(row => row.offer_id === feature.properties.offer_id && (row.source ?? "address") === feature.properties.portal);
                if (offer) openOffer(map, offer);
            });

            map.on('mouseenter', 'adres-locations-circle', () => {
                map.getCanvas().style.cursor = 'pointer';
            });
            map.on('mouseleave', 'adres-locations-circle', () => {
                map.getCanvas().style.cursor = '';
            });
        } else {
            const source = map.getSource('adres-locations') as maplibregl.GeoJSONSource | undefined;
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
            (map.getSource('adres-locations') as maplibregl.GeoJSONSource | undefined)?.setData(cachedGeoJSON);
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
        request, currentOffer, inspect, filtered, filters, clocks, scanStatus, kinds, possibleMatches, observedAt, unplaced, archive, failed, openOffer,
        sale, showAdresLocations,
        listings,
        toggleAdresLocations,
        refresh,
    };
}
