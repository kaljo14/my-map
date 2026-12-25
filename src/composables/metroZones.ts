import { ref } from 'vue'
import * as maplibregl from 'maplibre-gl'
import {
  type Map as LibreMap,
  type ExpressionSpecification,
} from 'maplibre-gl'
import TilesAPI from '@/api/tiles'
import { stationAt } from './metroPopup'
import { tr } from '@/language'
import { createLayerToggle, popupHeader, popupWrap } from './mapLayerUtils'

// The older "1200m" source only contains 400 m and 800 m polygons. Use
// SofiaPlan's cumulative catchments for all views, including location context.
const source = 'sofiaplan-metro-catchments'
const zones = {
  all: source,
  1200: 'transport-metro-access-1200m',
  800: 'transport-metro-access-800m',
}
const bands = [400, 800, 1200, 2000]
const score: ExpressionSpecification = ['to-number', ['get', 'score'], -1]
const colors: ExpressionSpecification = [
  'match',
  score,
  400,
  '#f7fbff',
  800,
  '#9ecae1',
  1200,
  '#3182bd',
  '#08306b',
]

function ensureZones(map: LibreMap) {
  if (map.getSource(source)) return
  map.addSource(source, {
    type: 'vector',
    tiles: [TilesAPI.getSofiaPlanMetroCatchmentsTileUrlTemplate()],
    maxzoom: 14,
  })
  const fills: string[] = []
  for (const zone of ['all', 1200, 800] as const) {
    const id = zones[zone]
    const color = zone === 'all' ? colors : zone === 800 ? '#6A1B9A' : '#1565C0'
    const filter: ExpressionSpecification =
      zone === 'all' ? ['in', score, ['literal', bands]] : ['==', score, zone]
    const common = {
      source,
      'source-layer': 'sofiaplan_metro_catchments_tiles',
      filter,
    }
    fills.push(id + '-fill')
    map.addLayer({
      ...common,
      id: id + '-fill',
      type: 'fill',
      // Place smaller zones above larger, overlapping polygons.
      layout: { visibility: 'none', 'fill-sort-key': ['-', 0, score] },
      paint: {
        'fill-color': color,
        'fill-opacity': zone === 'all' ? 0.45 : 0.3,
      },
    })
    map.addLayer({
      ...common,
      id: id + '-outline',
      type: 'line',
      layout: { visibility: 'none' },
      paint: { 'line-color': color, 'line-width': 1.5, 'line-opacity': 0.7 },
    })
  }
  let popup: maplibregl.Popup | undefined
  map.on('click', fills, (e) => {
    if (stationAt(map, e.point)) return
    // The feature order is arbitrary across tiles and overlapping facilities.
    const band = bands.find((m) =>
      e.features?.some((f) => Number(f.properties.score) === m),
    )
    if (!band) return
    popup?.remove()
    popup = new maplibregl.Popup({ maxWidth: '245px' })
      .setLngLat(e.lngLat)
      .setHTML(
        popupWrap(`
        ${popupHeader('train', 'Historical metro zones')}
        <strong>${tr('Smallest visible zone')} · 0–${band}${tr(' m')}</strong>
        <p>${tr('SofiaPlan model. Check current stations and walking routes separately.')}</p>
      `),
      )
      .addTo(map)
  })
  map.on('mouseenter', fills, () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', fills, () => {
    map.getCanvas().style.cursor = ''
  })
}

export function metroZoneToggle(zone: keyof typeof zones) {
  const show = ref(false)
  const id = zones[zone]
  return {
    show,
    toggle: createLayerToggle(
      show,
      [id + '-fill', id + '-outline'],
      ensureZones,
    ),
  }
}
