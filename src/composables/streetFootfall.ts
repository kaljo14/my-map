import type {
  ExpressionSpecification,
  FilterSpecification,
  LayerSpecification,
  Map as LibreMap,
  MapGeoJSONFeature,
  MapMouseEvent,
  VectorSourceSpecification,
} from 'maplibre-gl'
import type { Language } from '@/language'
import { footfallPlaces, say } from './intelligence'

export const footfallBands = [
  { min: 0, color: '#6676b6', title: ['Very quiet', 'Много слаб'] },
  { min: 25, color: '#278cbb', title: ['Quiet', 'Слаб'] },
  { min: 50, color: '#009980', title: ['Moderate', 'Умерен'] },
  { min: 75, color: '#ed8b16', title: ['Busy', 'Силен'] },
  { min: 95, color: '#d52a56', title: ['Busiest', 'Най-силен'] },
] as const

const placeColors = ['#7a8c9a', '#20a5ab', '#176dc1', '#664ac6', '#a01591']
export const placeBands = footfallPlaces.map((min, i) => ({
  min,
  color: placeColors[i]!,
  range: footfallPlaces[i + 1]
    ? min + '–' + (footfallPlaces[i + 1]! - 1)
    : min + '+',
}))

const destinations: ExpressionSpecification = [
  '+',
  ['get', 'shops'],
  ['get', 'food'],
  ['get', 'services'],
  ['get', 'attractions'],
]

// Colour, stroke weight and draw order always follow the same measure.
export function streetStyle(byPlaces: boolean) {
  const bands = byPlaces ? placeBands : footfallBands
  const order: ExpressionSpecification = byPlaces
    ? destinations
    : ['get', 'score']
  const busy = bands[3]!.min,
    busiest = bands[4]!.min
  const color: ExpressionSpecification = [
    'step',
    order,
    bands[0]!.color,
    ...bands.slice(1).flatMap((band) => [band.min, band.color]),
  ]
  const width: ExpressionSpecification = [
    'interpolate',
    ['linear'],
    ['zoom'],
    12,
    ['step', order, 1, busy, 1.6, busiest, 2.2],
    15,
    ['step', order, 2.5, busy, 3.8, busiest, 4.8],
    18,
    ['step', order, 5, busy, 7, busiest, 9],
  ]
  return { order, color, width }
}

export function footfallSource(origin: string): VectorSourceSpecification {
  return {
    type: 'vector',
    tiles: [origin + '/intelligence/footfall/{x}-{y}.pbf?v=20261230-2'],
    bounds: [23.12088, 42.54603, 23.56956, 42.83205],
    minzoom: 12,
    maxzoom: 12,
    attribution:
      '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> · <a href="/intelligence/footfall/method.txt">Eurostat · WorldPop</a>',
  }
}

export function streetFilter(
  min: number,
  unknown: boolean,
  minPlaces = 0,
): FilterSpecification {
  if (unknown) return ['==', ['get', 'score'], min || minPlaces ? -1 : 0]
  const activity: FilterSpecification = [
    '>=',
    ['get', 'score'],
    Math.max(1, min),
  ]
  if (!minPlaces) return activity
  return ['all', activity, ['>=', destinations, minPlaces]]
}

export function streetLayers(
  id: string,
  min: number,
  minPlaces = 0,
  byPlaces = false,
): LayerSpecification[] {
  const { order, color, width } = streetStyle(byPlaces)
  const base = {
    type: 'line',
    source: id,
    'source-layer': 'streets',
    minzoom: 12,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
  } as const
  return [
    {
      ...base,
      id: id + '-unknown',
      filter: streetFilter(min, true, minPlaces),
      paint: {
        'line-color': '#818996',
        'line-dasharray': [2, 2],
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 16, 3],
      },
    },
    {
      ...base,
      id,
      filter: streetFilter(min, false, minPlaces),
      layout: { ...base.layout, 'line-sort-key': order },
      paint: {
        'line-color': color,
        'line-width': width,
        'line-opacity': 0.9,
      },
    },
  ]
}

// A street is often thinner than a fingertip. Rank nearby lines by distance
// to the actual tap, so a busy overlaid street cannot win by paint order.
export function nearestStreet(
  map: LibreMap,
  e: MapMouseEvent,
  layers: string[],
) {
  const { x, y } = e.point
  const pad = matchMedia('(pointer: coarse)').matches ? 10 : 4
  const nearby = map.queryRenderedFeatures(
    [
      [x - pad, y - pad],
      [x + pad, y + pad],
    ],
    { layers },
  )
  let best: MapGeoJSONFeature | undefined
  let distance = Infinity
  for (const feature of nearby) {
    const g = feature.geometry
    if (g.type !== 'LineString' && g.type !== 'MultiLineString') continue
    for (const line of g.type === 'LineString'
      ? [g.coordinates]
      : g.coordinates) {
      let start
      for (const point of line) {
        const end = map.project([point[0]!, point[1]!])
        if (start) {
          const dx = end.x - start.x,
            dy = end.y - start.y
          const a = x - start.x,
            b = y - start.y
          const t = Math.max(
            0,
            Math.min(1, (a * dx + b * dy) / (dx * dx + dy * dy || 1)),
          )
          const d = Math.hypot(a - t * dx, b - t * dy)
          if (d < distance) {
            best = feature
            distance = d
          }
        }
        start = end
      }
    }
  }
  return best ? [best] : []
}

export function streetSummary(p: { score: number }, lang: Language) {
  const bg = lang === 'bg'
  const band = [...footfallBands].reverse().find((b) => b.min <= p.score)
  if (!band || !p.score)
    return {
      label: bg ? 'Недостатъчно данни' : 'Insufficient data',
      color: '#818996',
    }
  return {
    label: say(band.title, lang) + ' · ' + p.score + '/100',
    color: band.color,
  }
}

export type StreetSection = {
  id: number
  name: string
  center: [number, number]
  score: number
  low: number
  high: number
  risk: number
  road: number
  near: number
  total: number
  indoor: number
  shops: number
  food: number
  services: number
  attractions: number
  people: number
  transit: number
  routes: number
  places: number
  residents: number
  stops: number
}

export function streetSection(
  feature: MapGeoJSONFeature,
  center: [number, number],
): StreetSection {
  const p = feature.properties
  return {
    id: Number(feature.id),
    name: p.name ?? '',
    center,
    score: p.score,
    low: p.low,
    high: p.high,
    risk: p.risk,
    road: p.road,
    near: p.near,
    total: p.shops + p.food + p.services + p.attractions,
    shops: p.shops,
    food: p.food,
    services: p.services,
    attractions: p.attractions,
    people: p.people,
    transit: p.transit,
    indoor: p.indoor,
    routes: p.routes,
    places: p.places,
    residents: p.residents,
    stops: p.stops,
  }
}

// The 20-point rule is a caution for close comparisons, never a forecast of volume.
export function compareStreets(a: StreetSection, b: StreetSection) {
  if (a.id === b.id) return 'same'
  if (!(a.score && b.score)) return 'missing'
  if (Math.abs(a.score - b.score) < 20) return 'close'
  if ((a.score - b.score) * (a.total - b.total) <= 0) return 'diverge'
  if (a.risk || b.risk || a.road === 2 || b.road === 2) return 'verify'
  if (a.high >= b.low && b.high >= a.low) return 'overlap'
  return a.score > b.score ? 'first' : 'second'
}
