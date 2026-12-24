import { retailPreview } from '@/retailPreview'
import { tr } from '@/language'
import { pickingBuilding } from './buildingPicker';
import { ref } from 'vue';
import maplibregl, { type Map as MapLibreMap } from 'maplibre-gl';
import RetailListingsAPI, { type RetailListing } from '@/api/retailListings';

const TEAL = '#0d9488';
const TEAL_TRANSLUCENT = 'rgba(13, 148, 136, 0.35)';

export function useRetailListingsLayer() {
    const showRetailListings = ref(false);
    const siteRequest = ref<RetailListing>();
    const listings = ref<RetailListing[]>([]);

    let activePopup: maplibregl.Popup | null = null;
    let cachedGeoJSON: GeoJSON.FeatureCollection | null = null;

    function buildGeoJSON(data: RetailListing[]): GeoJSON.FeatureCollection {
        return {
            type: 'FeatureCollection',
            features: data.map(l => ({
                type: 'Feature' as const,
                geometry: {
                    type: 'Point' as const,
                    coordinates: [l.lng, l.lat],
                },
                properties: {
                    id: l.id,
                    title: l.title,
                    address: l.address ?? '',
                    lat: l.lat,
                    lng: l.lng,
                    size_sqm: l.size_sqm ?? null,
                    price_eur: l.price_eur ?? null,
                    listing_url: l.listing_url ?? '',
                    google_maps_url: l.google_maps_url ?? '',
                    is_exact: l.is_exact,
                    created_by: l.created_by ?? '',
                },
            })),
        };
    }

    function formatSize(sqm: number | null): string {
        if (!sqm) return '';
        return `${sqm.toLocaleString()}${tr(' m²')}`;
    }

    function formatPrice(eur: number | null): string {
        if (!eur) return '';
        return `\u20AC${eur.toLocaleString()}${tr('/mo')}`;
    }

    function buildPopup(item: RetailListing) {
        const box = document.createElement('div');
        box.style.cssText = 'font-family:system-ui;min-width:200px;max-width:300px;color:#4a4030;overflow-wrap:anywhere';
        function line(text: string, type = 'p') {
            const row = document.createElement(type);
            row.style.margin = '5px 0';
            row.textContent = text;
            box.append(row);
            return row;
        }
        line(item.title, 'h3');
        line(tr(item.is_exact ? 'Exact' : 'Approximate'), 'small').style.color = item.is_exact ? TEAL : '#a35904';
        if (item.address) line(tr('Address:') + ' ' + item.address);
        if (item.size_sqm) line(tr('Size:') + ' ' + formatSize(item.size_sqm));
        if (item.price_eur) line(tr('Price:') + ' ' + formatPrice(item.price_eur));
        function link(url: string | undefined, text: string) {
            if (!url || !/^https?:[/][/]/i.test(url)) return;
            const a = document.createElement('a');
            a.textContent = text;
            a.href = url;
            a.rel = 'noopener noreferrer';
            a.target = '_blank';
            a.style.cssText = 'display:block;color:#0d746d;margin:6px 0';
            box.append(a);
        }
        link(item.listing_url, tr('View listing') + ' ↗');
        link(item.google_maps_url, 'Google Maps ↗');
        if (!retailPreview) return box;
        const button = document.createElement('button');
        button.type = 'button';
        button.style.cssText = 'background:#0d746d;color:white;border:0;border-radius:6px;padding:8px 12px;cursor:pointer;margin-top:8px';
        button.textContent = tr('Save as site');
        button.onclick = () => { siteRequest.value = item; };
        box.append(button);
        return box;
    }

    async function ensureLayers(map: MapLibreMap) {
        if (!cachedGeoJSON) {
            listings.value = await RetailListingsAPI.getListings();
            cachedGeoJSON = buildGeoJSON(listings.value);
        }

        if (!map.getSource('retail-listings')) {
            map.addSource('retail-listings', {
                type: 'geojson',
                data: cachedGeoJSON,
            });

            // Exact locations: smaller, solid teal circles
            map.addLayer({
                id: 'retail-listings-exact',
                type: 'circle',
                source: 'retail-listings',
                filter: ['==', ['get', 'is_exact'], true],
                layout: { visibility: 'none' },
                paint: {
                    'circle-radius': 7,
                    'circle-color': TEAL,
                    'circle-stroke-color': '#fff',
                    'circle-stroke-width': 2,
                    'circle-opacity': 0.9,
                },
            });

            // Approximate locations: larger, translucent teal circles
            map.addLayer({
                id: 'retail-listings-approx',
                type: 'circle',
                source: 'retail-listings',
                filter: ['==', ['get', 'is_exact'], false],
                layout: { visibility: 'none' },
                paint: {
                    'circle-radius': 14,
                    'circle-color': TEAL_TRANSLUCENT,
                    'circle-stroke-color': TEAL,
                    'circle-stroke-width': 1.5,
                    'circle-opacity': 0.7,
                },
            });

            // Click handler for both layers
            for (const layerId of ['retail-listings-exact', 'retail-listings-approx']) {
                map.on('click', layerId, (e) => {
                    const feature = e.features?.[0];
                    if (!feature || pickingBuilding(map)) return;
                    const item = listings.value.find(row => String(row.id) === String(feature.properties.id));
                    if (!item) return;
                    activePopup?.remove();
                    activePopup = new maplibregl.Popup({ offset: 12 })
                        .setLngLat(e.lngLat)
                        .setDOMContent(buildPopup(item))
                        .addTo(map);
                });
                map.on('mouseenter', layerId, () => { map.getCanvas().style.cursor = 'pointer'; });
                map.on('mouseleave', layerId, () => { map.getCanvas().style.cursor = ''; });
            }
        } else {
            // Source exists — just update data
            const source = map.getSource('retail-listings') as maplibregl.GeoJSONSource | undefined;
            if (source) source.setData(cachedGeoJSON);
        }
    }

    const toggleRetailListings = async (map: MapLibreMap | null) => {
        if (!map) return;
        showRetailListings.value = !showRetailListings.value;
        if (!showRetailListings.value) {
            activePopup?.remove();
            activePopup = null;
        }
        try {
            await ensureLayers(map);
        } catch (e) {
            showRetailListings.value = !showRetailListings.value;
            console.error('[RetailListings] Failed to load listings:', e);
            return;
        }
        const vis = showRetailListings.value ? 'visible' : 'none';
        if (map.getLayer('retail-listings-exact')) {
            map.setLayoutProperty('retail-listings-exact', 'visibility', vis);
        }
        if (map.getLayer('retail-listings-approx')) {
            map.setLayoutProperty('retail-listings-approx', 'visibility', vis);
        }
    };

    const refresh = async (map: MapLibreMap | null) => {
        if (!map) return;
        cachedGeoJSON = null;
        listings.value = await RetailListingsAPI.getListings();
        cachedGeoJSON = buildGeoJSON(listings.value);
        const source = map.getSource('retail-listings') as maplibregl.GeoJSONSource | undefined;
        if (source) source.setData(cachedGeoJSON);
    };

    return {
        siteRequest,
        showRetailListings,
        listings,
        toggleRetailListings,
        refresh,
    };
}
