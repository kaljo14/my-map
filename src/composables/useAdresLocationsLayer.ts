import { pickingBuilding } from './buildingPicker';
import { ref } from 'vue';
import maplibregl, { type Map as MapLibreMap } from 'maplibre-gl';
import AdresLocationsAPI, { addressLink, rentChange, sofiaDate, type AddressOffer, type AdresLocation } from '@/api/adresLocations';

const PURPLE = '#7c3aed';
const PURPLE_TRANSLUCENT = 'rgba(124, 58, 237, 0.3)';

export function useAdresLocationsLayer() {
    const showAdresLocations = ref(false);
    const listings = ref<AdresLocation[]>([]);

    const archive = ref<AddressOffer[]>([]);
    const unplaced = ref<AddressOffer[]>([]);
    const observedAt = ref<string | null>(null);
    const failed = ref(false);
    const local = import.meta.env.VITE_LOCAL_GUEST === true;

    let activePopup: maplibregl.Popup | null = null;
    let cachedGeoJSON: GeoJSON.FeatureCollection | null = null;

    function buildGeoJSON(data: AdresLocation[]): GeoJSON.FeatureCollection {
        return {
            type: 'FeatureCollection',
            features: data.map(l => ({
                type: 'Feature' as const,
                geometry: {
                    type: 'Point' as const,
                    coordinates: [l.lng, l.lat],
                },
                properties: {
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
        line(offer.price_eur == null ? 'Price on request' : '€' + offer.price_eur.toLocaleString() + '/mo', 'font-weight:650');
        line([offer.area_sqm && offer.area_sqm + ' m²', offer.price_per_sqm && '€' + offer.price_per_sqm.toFixed(2) + '/m²',
            formatFloor(offer.floor ?? null)].filter(Boolean).join(' · '));
        const change = rentChange(offer);
        if (change) {
            line(change.label + ' from €' + change.previous.price_eur?.toLocaleString() + '/mo', 'font-weight:600');
            line('Previous observation · ' + sofiaDate(change.previous.observed_at), 'color:#666;font-size:12px');
            if (change.areaChanged) line('Area changed from ' + change.previous.area_sqm + ' m²');
        }
        if (offer.address_text) line(offer.address_text);
        line('Approximate location', 'color:#666;font-size:12px');
        if (offer.missing_count) line('Missing from latest scan');
        const href = addressLink(offer.url);
        if (href) {
            const link = document.createElement('a');
            link.href = href;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.style.cssText = 'color:#6d28d9;font-weight:600';
            link.textContent = 'View on address.bg →';
            content.append(link);
        }
        activePopup?.remove();
        activePopup = new maplibregl.Popup({ offset: 12, maxWidth: '340px' })
            .setLngLat([offer.lng, offer.lat]).setDOMContent(content).addTo(map);
    }

    async function load() {
        const snapshot = local ? await AdresLocationsAPI.current() : null;
        if (snapshot?.observed_at) {
            if (snapshot.observed_at === observedAt.value) return;
            archive.value = snapshot.archive;
            listings.value = snapshot.offers.filter((o): o is AdresLocation => o.lat != null && o.lng != null);
            unplaced.value = snapshot.offers.filter(o => o.lat == null || o.lng == null);
            observedAt.value = snapshot.observed_at;
        } else {
            listings.value = await AdresLocationsAPI.getListings();
            archive.value = [];
            unplaced.value = [];
            observedAt.value = null;
        }
        activePopup?.remove();
        cachedGeoJSON = buildGeoJSON(listings.value);
    }

    async function ensureLayers(map: MapLibreMap) {
        if (!cachedGeoJSON || local) await load();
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
                        'Магазин', '#16a34a',
                        'Офис', '#2563eb',
                        'Цех/Склад', '#d97706',
                        'Офис Сграда/Търговски център', '#7c3aed',
                        PURPLE,
                    ],
                    'circle-stroke-color': '#fff',
                    'circle-stroke-width': 1.5,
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

            // Click handler
            map.on('click', 'adres-locations-circle', (e) => {
                const feature = e.features?.[0];
                if (!feature || pickingBuilding(map)) return;
                const offer = listings.value.find(row => row.offer_id === feature.properties.offer_id);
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

    const toggleAdresLocations = async (map: MapLibreMap | null) => {
        if (!map) return;
        showAdresLocations.value = !showAdresLocations.value;
        try {
            if (showAdresLocations.value) await ensureLayers(map);
            else activePopup?.remove();
            failed.value = false;
        } catch (e) {
            failed.value = true;
            if (!local) showAdresLocations.value = false;
            console.error('[AdresLocations] Failed to load listings:', e);
            return;
        }
        const vis = showAdresLocations.value ? 'visible' : 'none';
        for (const layerId of ['adres-locations-circle', 'adres-locations-halo']) {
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
                for (const id of ['adres-locations-circle', 'adres-locations-halo']) {
                    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible');
                }
            }
        } catch {
            failed.value = true;
        }
    };

    return {
        observedAt, unplaced, archive, failed, openOffer,
        showAdresLocations,
        listings,
        toggleAdresLocations,
        refresh,
    };
}
