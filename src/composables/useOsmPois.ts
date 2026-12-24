import { tr } from '@/language'
import { ref, watch } from 'vue';
import maplibregl, { type Map as MapLibreMap } from 'maplibre-gl';
import TilesAPI from '@/api/tiles';

import { badgeLayout, type Badge } from './mapBadges';
import { categories, places, poiBadge, poiKey } from './poiBadges';

function badgeSvg({ color, path }: Badge, size: number) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="1" y="1" width="22" height="22" rx="6" fill="${color}" stroke="white" stroke-width="1.5"/>
        <path transform="translate(4 4) scale(.66667)" fill="white" d="${path}"/>
    </svg>`;
}

const GROCERY_SHOP_TYPES = ['supermarket', 'convenience', 'grocery', 'greengrocer', 'deli'];

const LEGEND_ENTRIES = [
    { key: 'food',      label: 'Food & Drink' },
    { key: 'retail',    label: 'Retail' },
    { key: 'education', label: 'Education' },
    { key: 'health',    label: 'Health' },
    { key: 'finance',   label: 'Finance' },
    { key: 'culture',   label: 'Culture' },
    { key: 'leisure',   label: 'Leisure' },
    { key: 'other',     label: 'Other' },
] as const;

function poiLabel(p: Record<string, any>): string {
    return p.name
        || p.amenity?.replace(/_/g, ' ')
        || p.shop?.replace(/_/g, ' ')
        || p.tourism?.replace(/_/g, ' ')
        || p.leisure?.replace(/_/g, ' ')
        || p.category || '—';
}

export function useOsmPois() {
    const showOsmPois = ref(false);
    const activeCategoryFilter = ref<string | null>(null);
    const areaPolygon = ref<[number, number][] | null>(null); // [lat, lng] pairs

    let activePopup: maplibregl.Popup | null = null;
    let legendContainer: HTMLElement | null = null;
    let mapRef: MapLibreMap | null = null;

    function applyFilter(map: MapLibreMap) {
        if (!map.getLayer('osm-pois-layer')) return;

        const baseFilters: maplibregl.ExpressionSpecification[] = [];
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
        areaPolygon.value = polygon;
        const m = map ?? mapRef;
        if (m) applyFilter(m);
    }

    // ── Legend (Vue overlay) ─────────────────────────────────────────────────
    // Legend is mounted as a DOM element injected into the map container.

    function buildLegendElement(): HTMLElement {
        const div = document.createElement('div');
        div.className = 'poi-legend maplibregl-ctrl';

        const rows = LEGEND_ENTRIES.map(e => `
            <div class="poi-legend-row" data-key="${e.key}" title="${tr('Filter to')} ${tr(e.label)}">
                ${badgeSvg(categories[e.key], 20)}
                <span class="poi-legend-label">${tr(e.label)}</span>
            </div>
        `).join('');

        div.innerHTML = `
            <div class="poi-legend-title">${tr('OSM POIs')}</div>
            ${rows}
            <div class="poi-legend-clear" style="display:none"><span class="material-symbols-outlined" style="font-size:14px;vertical-align:middle">close</span> ${tr('Show all')}</div>
        `;

        div.querySelectorAll<HTMLElement>('.poi-legend-row').forEach(row => {
            row.addEventListener('click', e => {
                e.stopPropagation();
                const key = row.dataset.key!;
                activeCategoryFilter.value = activeCategoryFilter.value === key ? null : key;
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
        const clearBtn = container.querySelector<HTMLElement>('.poi-legend-clear');
        container.querySelectorAll<HTMLElement>('.poi-legend-row').forEach(row => {
            const key = row.dataset.key;
            row.classList.toggle('dimmed', activeCategoryFilter.value !== null && key !== activeCategoryFilter.value);
        });
        if (clearBtn) clearBtn.style.display = activeCategoryFilter.value ? 'block' : 'none';
    }

    // ── Layer ────────────────────────────────────────────────────────────────

    function ensureLayer(map: MapLibreMap) {
        mapRef = map;
        if (map.getSource('osm-pois')) return;

        const tileUrl = TilesAPI.getOsmPoisTileUrlTemplate();
        map.addSource('osm-pois', {
            type: 'vector',
            tiles: [tileUrl],
            minzoom: 10,
            maxzoom: 16,
        });

        map.addLayer({
            id: 'osm-pois-layer',
            type: 'symbol',
            source: 'osm-pois',
            'source-layer': 'osm_pois',
            layout: badgeLayout(map, 'poi-', { ...categories, ...places }, poiKey),
        });

        map.on('click', 'osm-pois-layer', (e) => {
            const p = e.features?.[0]?.properties ?? {};
            if (GROCERY_SHOP_TYPES.includes(p.shop)) return;
            const badge = poiBadge(p);
            const label = poiLabel(p);
            const cat = (p.category ?? 'other').replace(/_/g, ' ');

            const tagEntries: Array<{ key: string; value: string }> = [];
            for (const key of ['amenity', 'shop', 'tourism', 'leisure'] as const) {
                if (p[key]) tagEntries.push({ key, value: p[key].replace(/_/g, ' ') });
            }
            const chips = tagEntries.map(({ key, value }) => `
                <span style="display:inline-flex;align-items:center;gap:3px;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:4px;padding:2px 6px;font-size:10px;color:#475569;white-space:nowrap">
                    <span style="font-size:9px;color:#94a3b8;text-transform:uppercase;letter-spacing:.04em">${key}</span>
                    <span style="color:#1e293b">${value}</span>
                </span>
            `).join('');

            const osmUrl = `https://www.openstreetmap.org/?mlat=${e.lngLat.lat.toFixed(6)}&mlon=${e.lngLat.lng.toFixed(6)}&zoom=19`;

            activePopup?.remove();
            activePopup = new maplibregl.Popup({ maxWidth: '260px' })
                .setLngLat(e.lngLat)
                .setHTML(`
                    <div style="font-family:system-ui,sans-serif;padding:2px 0;min-width:180px">
                        <div style="margin-bottom:5px;line-height:1">${badgeSvg(badge, 30)}</div>
                        <div style="font-weight:700;font-size:14px;margin-bottom:8px;color:#1a1a1a;line-height:1.3">${label}</div>
                        ${chips ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px">${chips}</div>` : ''}
                        <div style="display:flex;align-items:center;gap:5px;padding-top:7px;border-top:1px solid #e2e8f0">
                            <span style="width:8px;height:8px;border-radius:50%;background:${badge.color};flex-shrink:0;display:inline-block"></span>
                            <span style="font-size:11px;color:#64748b;text-transform:capitalize">${cat}</span>
                            <a href="${osmUrl}" target="_blank" rel="noopener" style="margin-left:auto;font-size:10px;color:#3b82f6;text-decoration:none;white-space:nowrap">OSM ↗</a>
                        </div>
                    </div>
                `)
                .addTo(map);
        });

        map.on('mouseenter', 'osm-pois-layer', () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', 'osm-pois-layer', () => { map.getCanvas().style.cursor = ''; });

        // Sync legend category filter + area polygon → MapLibre layer filter
        watch(activeCategoryFilter, () => applyFilter(map));
    }

    function attachLegend(map: MapLibreMap) {
        if (legendContainer) return;
        legendContainer = buildLegendElement();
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
            ensureLayer(map);
            map.setLayoutProperty('osm-pois-layer', 'visibility', 'visible');
            attachLegend(map);
        } else {
            if (map.getLayer('osm-pois-layer')) {
                map.setLayoutProperty('osm-pois-layer', 'visibility', 'none');
            }
            detachLegend();
        }
    };

    return {
        showOsmPois,
        toggleOsmPois,
        setAreaPolygon,
    };
}
