import { poiMinZoom, poiSource, poiCategory, poiCategories, poiCoverage, poiDetails, visiblePoiCategory, communityPoiFilter } from './poiSnapshot';
import { businessSelector } from '@/businessSelector';
import { lang, tr } from '@/language'
import { computed, createApp, ref, watch, onScopeDispose } from 'vue';
import { offerHit } from './mapHits';
import { wording } from './businessEvidence';
import PoiCard from '@/components/map/PoiCard.vue';
import * as maplibregl from 'maplibre-gl';
import { type Map as MapLibreMap } from 'maplibre-gl';
import TilesAPI from '@/api/tiles';

import { badgeLayout, type Badge } from './mapBadges';
import { categories, places, poiBadge, poiKey } from './poiBadges';

function badgeSvg({ color, path }: Badge, size: number) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="1" y="1" width="22" height="22" rx="6" fill="${color}" stroke="white" stroke-width="1.5"/>
        <path transform="translate(4 4) scale(.66667)" fill="white" d="${path}"/>
    </svg>`;
}

const legendKeys = Object.keys(poiCategories).filter(key => visiblePoiCategory(key));

export function useOsmPois() {
    const showOsmPois = ref(false);
    const activeCategoryFilter = ref<string | null>(null);
    const areaPolygon = ref<[number, number][] | null>(null); // [lat, lng] pairs

    const failed = ref(false);
    const loading = ref(false);
    const empty = ref(false);
    const zoom = ref(0);
    const needsZoom = computed(() => zoom.value < poiMinZoom);
    const coverage = computed(poiCoverage);
    const status = computed(() => {
        if (needsZoom.value) return wording(`Zoom to level ${poiMinZoom} or closer.`, `Увеличете до ниво ${poiMinZoom} или повече.`);
        if (failed.value) return wording('Some POI tiles failed to load.', 'Част от точките не се заредиха.');
        if (loading.value) return tr('Loading…');
        if (empty.value) return wording('No matching icons in view.', 'Няма видими точки в този изглед.');
        return '';
    });
    const inArea = computed(() => !!areaPolygon.value?.length);
    const filters = computed(() => legendKeys.map(key => ({ key, label: poiCategory(key) })));

    let activePopup: maplibregl.Popup | null = null;
    let legendContainer: HTMLElement | null = null;
    let mapRef: MapLibreMap | null = null;

    function retry() {
        if (!showOsmPois.value || !mapRef?.getSource('osm-pois')) return;
        failed.value = false;
        loading.value = true;
        mapRef.refreshTiles('osm-pois');
        mapRef.triggerRepaint();
    }

    function zoomIn() {
        mapRef?.easeTo({ zoom: Math.max(14, mapRef.getZoom()) });
    }

    function setCategory(key: string) {
        activeCategoryFilter.value = visiblePoiCategory(key) ? key : null;
    }

    watch(activeCategoryFilter, () => {
        activePopup?.remove();
        if (mapRef) applyFilter(mapRef);
        if (legendContainer) updateLegendState(legendContainer);
    });
    watch([status, inArea], () => {
        if (legendContainer) updateLegendState(legendContainer);
    });
    watch(lang, () => {
        if (!mapRef || !legendContainer) return;
        legendContainer.remove();
        legendContainer = null;
        attachLegend(mapRef);
    });
    onScopeDispose(() => {
        activePopup?.remove();
        legendContainer?.remove();
        mapRef = null;
    });

    function applyFilter(map: MapLibreMap) {
        if (!map.getLayer('osm-pois-layer')) return;

        loading.value = showOsmPois.value;
        const baseFilters: maplibregl.ExpressionSpecification[] = businessSelector ? [] : [communityPoiFilter];
        if (activeCategoryFilter.value) {
            baseFilters.push(['==', ['get', 'category'], activeCategoryFilter.value]);
        }
        if (areaPolygon.value && areaPolygon.value.length >= 3) {
            const coords = [...areaPolygon.value, areaPolygon.value[0]!].map(([lat, lng]) => [lng, lat]);
            baseFilters.push(['within', { type: 'Polygon', coordinates: [coords] }] as maplibregl.ExpressionSpecification);
        }

        if (baseFilters.length === 0) {
            map.setFilter('osm-pois-layer', null);
        } else if (baseFilters.length === 1) {
            map.setFilter('osm-pois-layer', baseFilters[0]!);
        } else {
            map.setFilter('osm-pois-layer', ['all', ...baseFilters]);
        }
    }

    function setAreaPolygon(polygon: [number, number][] | null, map: MapLibreMap | null) {
        activePopup?.remove();
        areaPolygon.value = polygon;
        const m = map ?? mapRef;
        if (m) applyFilter(m);
    }

    // ── Legend (Vue overlay) ─────────────────────────────────────────────────
    // Legend is mounted as a DOM element injected into the map container.

    function buildLegendElement(): HTMLElement {
        const div = document.createElement('div');
        div.className = 'poi-legend maplibregl-ctrl';

        const rows = filters.value.map(e => `
            <button type="button" class="poi-legend-row" style="border:0;background:transparent;width:100%;min-height:36px" data-key="${e.key}" title="${tr('Filter to')} ${e.label}">
                ${badgeSvg(categories[e.key], 20)}
                <span class="poi-legend-label" style="font-size:12px">${e.label}</span>
            </button>
        `).join('');

        div.innerHTML = `
            <details>
            <summary class="poi-legend-title" style="cursor:pointer;margin:0;padding:4px 0">${tr('OSM POIs')}</summary>
            <p style="font-size:12px;max-width:160px;color:#475569;margin:4px 0">${coverage.value}</p>
            <p role="status" style="font-size:12px;max-width:160px;color:#713d15;margin:4px 0"></p>
            <button type="button" class="poi-retry" style="border:1px solid #475569;background:white;border-radius:6px;color:#172033;cursor:pointer;padding:7px"></button>
            ${rows}
            <button type="button" class="poi-legend-clear" style="display:none"><span class="material-symbols-outlined" style="font-size:14px;vertical-align:middle">close</span> ${tr('Show all')}</button></details>
        `;

        div.style.cssText = 'max-height:45%;overflow-y:auto;z-index:8;max-width:195px';
        if (window.innerWidth < 768) div.style.bottom = '80px';
        div.querySelector('.poi-retry')!.addEventListener('click', () => needsZoom.value ? zoomIn() : retry());
        div.querySelector('details')!.open = window.innerWidth >= 768;
        div.querySelectorAll<HTMLElement>('.poi-legend-row').forEach(row => {
            row.addEventListener('click', e => {
                e.stopPropagation();
                const key = row.dataset.key!;
                setCategory(activeCategoryFilter.value === key ? '' : key);
                updateLegendState(div);
            });
        });

        div.querySelector<HTMLElement>('.poi-legend-clear')!.addEventListener('click', e => {
            e.stopPropagation();
            activeCategoryFilter.value = null;
            updateLegendState(div);
        });

        div.addEventListener('click', e => e.stopPropagation());
        return div;
    }

    function updateLegendState(container: HTMLElement) {
        const active = filters.value.find(entry => entry.key === activeCategoryFilter.value);
        container.querySelector('summary')!.textContent = [
            tr('OSM POIs'), active?.label, inArea.value && wording('Drawn area', 'В зоната'),
            failed.value && !needsZoom.value && '⚠',
        ].filter(Boolean).join(' · ');
        container.querySelector('[role=status]')!.textContent = status.value;
        const button = container.querySelector<HTMLButtonElement>('.poi-retry')!;
        button.style.display = needsZoom.value || failed.value ? 'block' : 'none';
        button.textContent = needsZoom.value ? wording('Zoom in', 'Приближи') : tr('Retry');
        const clearBtn = container.querySelector<HTMLElement>('.poi-legend-clear');
        container.querySelectorAll<HTMLElement>('.poi-legend-row').forEach(row => {
            const key = row.dataset.key;
            row.setAttribute('aria-pressed', String(key === activeCategoryFilter.value));
            row.classList.toggle('dimmed', activeCategoryFilter.value !== null && key !== activeCategoryFilter.value);
        });
        if (clearBtn) clearBtn.style.display = activeCategoryFilter.value ? 'block' : 'none';
    }

    // ── Layer ────────────────────────────────────────────────────────────────

    function ensureLayer(map: MapLibreMap) {
        mapRef = map;
        if (map.getSource('osm-pois')) return;

        // A missing tile is not evidence that no places exist. Keep failures
        // visible until the user reloads, even if other tiles arrived normally.
        map.on('error', event => {
            if (showOsmPois.value && 'sourceId' in event && event.sourceId === 'osm-pois') {
                failed.value = true;
                loading.value = false;
            }
        });
        map.on('sourcedataloading', event => {
            if (showOsmPois.value && event.sourceId === 'osm-pois') loading.value = true;
        });
        map.on('moveend', () => { zoom.value = map.getZoom(); });
        map.on('idle', () => {
            if (!showOsmPois.value || !map.getLayer('osm-pois-layer')) return;
            loading.value = false;
            empty.value = !needsZoom.value && !map.queryRenderedFeatures({ layers: ['osm-pois-layer'] }).length;
        });
        const tileUrl = TilesAPI.getOsmPoisTileUrlTemplate();
        map.addSource('osm-pois', {
            type: 'vector',
            tiles: [tileUrl],
            attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> · ODbL 1.0',
            minzoom: poiMinZoom,
            maxzoom: 16,
        });

        map.addLayer({
            id: 'osm-pois-layer',
            type: 'symbol',
            minzoom: poiMinZoom,
            source: 'osm-pois',
            'source-layer': poiSource,
            ...(!businessSelector && { filter: communityPoiFilter }),
            layout: badgeLayout(map, 'poi-', { ...categories, ...places }, poiKey),
        });

        map.on('click', 'osm-pois-layer', (e) => {
            const seen = new Set<string>();
            for (const feature of e.features ?? []) {
                if (feature.geometry.type !== 'Point') continue;
                const p = feature.properties;
                const [lng, lat] = feature.geometry.coordinates as [number, number];
                const { name, tags, category, url } = poiDetails(p, lng, lat);
                if (seen.has(url)) continue;
                seen.add(url);
                offerHit(map, e, 80, name + ' · OSM', () => {
                    if (!showOsmPois.value) return;
                    const el = document.createElement('div');
                    const app = createApp(PoiCard, { ...poiBadge(p), category, name, tags, url });
                    app.mount(el);
                    activePopup?.remove();
                    activePopup = new maplibregl.Popup({ maxWidth: 'min(266px, 86vw)', offset: 14 })
                        .setLngLat([lng, lat]).setDOMContent(el).addTo(map);
                    activePopup.once('close', () => app.unmount());
                });
            }
        });
        map.on('mouseenter', 'osm-pois-layer', () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', 'osm-pois-layer', () => { map.getCanvas().style.cursor = ''; });
    }

    function attachLegend(map: MapLibreMap) {
        if (legendContainer) return;
        legendContainer = buildLegendElement();
        updateLegendState(legendContainer);
        // Position it in the bottom-right corner of the map container
        const mapEl = map.getContainer();
        mapEl.appendChild(legendContainer);
    }

    function detachLegend() {
        legendContainer?.remove();
        legendContainer = null;
        activeCategoryFilter.value = null;
    }

    const toggleOsmPois = (map: MapLibreMap | null) => {
        if (!map) return;
        showOsmPois.value = !showOsmPois.value;

        if (showOsmPois.value) {
            zoom.value = map.getZoom();
            ensureLayer(map);
            if (failed.value) retry();
            applyFilter(map);
            map.setLayoutProperty('osm-pois-layer', 'visibility', 'visible');
            attachLegend(map);
        } else {
            if (map.getLayer('osm-pois-layer')) {
                map.setLayoutProperty('osm-pois-layer', 'visibility', 'none');
            }
            activePopup?.remove();
            detachLegend();
        }
    };

    return {
        showOsmPois,
        filters,
        inArea,
        status,
        coverage,
        failed,
        retry,
        zoomIn,
        needsZoom,
        toggleOsmPois,
        setAreaPolygon,
        activeCategoryFilter,
        setCategory,
    };
}
