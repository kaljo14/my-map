import { businessSelector } from '@/businessSelector'
import { tr } from '@/language'
import { pickingBuilding } from './buildingPicker';
import { ref, getCurrentScope, onScopeDispose } from 'vue';
import { offerHit } from './mapHits';
import { visibleRetailListing } from './retailScope'
import { hasCoordinates, needsReview, observationDate, wording, webLink } from './businessEvidence';
import * as maplibregl from 'maplibre-gl';
import { type Map as MapLibreMap } from 'maplibre-gl';
import RetailListingsAPI, { type RetailListing } from '@/api/retailListings';

const TEAL = '#0d9488';
const TEAL_TRANSLUCENT = 'rgba(13, 148, 136, 0.35)';

export function useRetailListingsLayer(business = businessSelector) {
    const showRetailListings = ref(false);
    const siteRequest = ref<RetailListing>();
    const listings = ref<RetailListing[]>([]);

    let activePopup: maplibregl.Popup | null = null;
    const loading = ref(false);
    const failed = ref(false);
    let request = 0;
    if (getCurrentScope()) onScopeDispose(() => {
        request++;
        activePopup?.remove();
    });

    function buildGeoJSON(data: RetailListing[]): GeoJSON.FeatureCollection {
        return {
            type: 'FeatureCollection',
            features: data.map(l => ({
                type: 'Feature' as const,
                geometry: {
                    type: 'Point' as const,
                    coordinates: [l.lng, l.lat],
                },
                properties: { id: l.id, is_exact: l.is_exact },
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
        box.style.cssText = 'font:13px/1.45 system-ui;width:min(238px,64vw);max-height:45vh;overflow-y:auto;color:#172033;overflow-wrap:anywhere';
        function line(text: string, type = 'p') {
            const row = document.createElement(type);
            row.style.margin = '5px 0';
            row.textContent = text;
            box.append(row);
            return row;
        }
        line(tr('Manual retail'), 'small');
        line(item.title, 'h3').style.cssText = 'font-size:16px;font-weight:700;margin:4px 0';
        line(wording('Availability unverified', 'Наличността не е потвърдена')).style.color = '#904000';
        line(wording('Entered', 'Добавен') + ' · ' + observationDate(item.created_at));
        line(wording('Last edit', 'Последна промяна') + ' · ' + observationDate(item.updated_at));
        line(wording('Verification and expiry dates unknown', 'Неизвестни дати на проверка и изтичане'), 'small');
        if (needsReview(item.updated_at ?? item.created_at, 30))
            line(wording('Review overdue · check with advertiser', 'Нужна е проверка при обявителя')).style.color = '#904000';

        line(tr(item.is_exact ? 'Exact' : 'Approximate'), 'small').style.color = item.is_exact ? TEAL : '#a35904';
        if (item.address) line(tr('Address:') + ' ' + item.address);
        if (item.size_sqm) line(tr('Size:') + ' ' + formatSize(item.size_sqm));
        if (item.price_eur) line(tr('Price:') + ' ' + formatPrice(item.price_eur));
        function link(url: string | undefined, text: string) {
            const href = webLink(url);
            if (!href) return;
            const a = document.createElement('a');
            a.textContent = text;
            a.href = href;
            a.rel = 'noopener noreferrer';
            a.target = '_blank';
            a.style.cssText = 'display:block;color:#0d746d;margin:6px 0';
            box.append(a);
        }
        link(item.listing_url, tr('View listing') + ' ↗');
        link(item.google_maps_url, 'Google Maps ↗');
        if (!business) return box;
        const button = document.createElement('button');
        button.type = 'button';
        button.style.cssText = 'background:#0d746d;color:white;border:0;border-radius:6px;padding:8px 12px;cursor:pointer;margin-top:8px';
        button.textContent = tr('Save as site');
        button.onclick = () => { activePopup?.remove(); siteRequest.value = item; };
        box.append(button);
        return box;
    }

    function ensureLayers(map: MapLibreMap) {
        const data = buildGeoJSON(listings.value);
        if (!map.getSource('retail-listings')) {
            map.addSource('retail-listings', {
                type: 'geojson',
                data,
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

            const layers = ['retail-listings-exact', 'retail-listings-approx'];
            map.on('click', layers, (e) => {
                if (pickingBuilding(map)) return;
                const hits = new Set(e.features?.map(f => String(f.properties.id)));
                for (const item of listings.value.filter(row => hits.has(String(row.id)))) {
                    offerHit(map, e, 95, item.title + ' · ' + tr('Manual retail'), () => {
                        if (!showRetailListings.value || !listings.value.includes(item)) return;
                        activePopup?.remove();
                        activePopup = new maplibregl.Popup({ offset: 12, maxWidth: 'min(285px, 85vw)' })
                            .setLngLat([item.lng, item.lat])
                            .setDOMContent(buildPopup(item))
                            .addTo(map);
                    });
                }
            });
            for (const layerId of layers) {
                map.on('mouseenter', layerId, () => { map.getCanvas().style.cursor = 'pointer'; });
                map.on('mouseleave', layerId, () => { map.getCanvas().style.cursor = ''; });
            }
        } else {
            // Source exists — just update data
            const source = map.getSource('retail-listings') as maplibregl.GeoJSONSource | undefined;
            if (source) source.setData(data);
        }
    }

    function visible(map: MapLibreMap, show: boolean) {
        for (const id of ['retail-listings-exact', 'retail-listings-approx']) {
            if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none');
        }
    }

    const refresh = async (map: MapLibreMap | null) => {
        if (!business || !map || !showRetailListings.value) return;
        const generation = ++request;
        loading.value = true;
        failed.value = false;
        activePopup?.remove();
        visible(map, false);
        listings.value = [];
        try {
            const rows = await RetailListingsAPI.getListings();
            if (request !== generation) return;
            listings.value = rows.filter(item => hasCoordinates(item) && visibleRetailListing(item, business));
            ensureLayers(map);
            visible(map, true);
        } catch {
            if (request === generation) failed.value = true;
        } finally {
            if (request === generation) loading.value = false;
        }
    };

    const toggleRetailListings = async (map: MapLibreMap | null) => {
        if (!business || !map) return;
        showRetailListings.value = !showRetailListings.value;
        if (showRetailListings.value) return refresh(map);
        request++;
        activePopup?.remove();
        loading.value = failed.value = false;
        visible(map, false);
    };

    return {
        siteRequest,
        loading,
        failed,
        showRetailListings,
        listings,
        toggleRetailListings,
        refresh,
    };
}
