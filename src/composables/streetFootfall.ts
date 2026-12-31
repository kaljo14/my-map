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
import { footfallPlaces, say, type StreetMeasure } from './intelligence'

export const footfallBands = [
  { min: 0, color: '#6676b6', title: ['Very quiet', 'Много слаб'] },
  { min: 25, color: '#278cbb', title: ['Quiet', 'Слаб'] },
  { min: 50, color: '#009980', title: ['Moderate', 'Умерен'] },
  { min: 75, color: '#ed8b16', title: ['Busy', 'Силен'] },
  { min: 95, color: '#d52a56', title: ['Local hotspot', 'Местен пик'] },
] as const

export const cityPeak = {
  min: 90,
  color: '#8515bd',
  title: ['Sofia peak', 'Пик за София'],
} as const
export const mainStreetColor = '#1b2840'
export const cityBands = [
  ...footfallBands.slice(0, 3),
  { min: 65, color: '#ed8b16', title: ['Active', 'Оживен'] },
  { min: 75, color: '#d52a56', title: ['Busy', 'Силен'] },
  cityPeak,
] as const

export function trafficLegend(by: StreetMeasure) {
  const bands = by === 'city' ? cityBands : footfallBands
  const rows = bands.map((band, i) => {
    const max = (bands[i + 1]?.min ?? 101) - 1
    return { ...band, max, range: (band.min || 1) + '–' + max }
  })
  if (by === 'local')
    rows.push({ ...cityPeak, max: 100, range: cityPeak.min + '+' })
  return rows
}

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

// The places view keeps the same local activity filter as existing shared links.
function activityField(by: StreetMeasure): ExpressionSpecification {
  return ['get', by === 'city' ? 'score' : 'local']
}

// The outline and drawing priority identify the main street independently
// of the colour scale. City peaks still take priority at intersections.
export function streetStyle(by: StreetMeasure) {
  const bands =
    by === 'places' ? placeBands : by === 'local' ? footfallBands : cityBands
  const value = by === 'places' ? destinations : activityField(by)
  const peak: ExpressionSpecification = ['>=', ['get', 'score'], cityPeak.min]
  const main: ExpressionSpecification = [
    '>',
    ['coalesce', ['get', 'main'], 0],
    0,
  ]
  const order: ExpressionSpecification =
    by === 'places'
      ? value
      : [
          'case',
          peak,
          ['+', 200, ['get', 'score']],
          main,
          ['+', 100, value],
          value,
        ]
  const busy = bands[3]!.min,
    busiest = bands[4]!.min
  const rangeColor: ExpressionSpecification = [
    'step',
    value,
    bands[0]!.color,
    ...bands.slice(1).flatMap((band) => [band.min, band.color]),
  ]
  const color: ExpressionSpecification =
    by === 'local' ? ['case', peak, cityPeak.color, rangeColor] : rangeColor
  function stroke(
    normal: number,
    active: number,
    high: number,
    highlighted: number,
    top: number,
  ): ExpressionSpecification {
    const base: ExpressionSpecification = [
      'step',
      value,
      normal,
      busy,
      active,
      busiest,
      high,
    ]
    return by === 'places' ? base : ['case', peak, top, main, highlighted, base]
  }
  const width: ExpressionSpecification = [
    'interpolate',
    ['linear'],
    ['zoom'],
    12,
    stroke(1, 1.6, 2.2, 2.8, 4),
    15,
    stroke(2.5, 3.8, 4.8, 5.8, 7),
    18,
    stroke(5, 7, 9, 10, 12),
  ]
  return { order, color, width }
}

export function footfallSource(origin: string): VectorSourceSpecification {
  return {
    type: 'vector',
    tiles: [origin + '/intelligence/footfall/{x}-{y}.pbf?v=20261231-3'],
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
  by: StreetMeasure = 'local',
): ExpressionSpecification {
  const field = activityField(by)
  if (unknown) return ['==', field, min || minPlaces ? -1 : 0]
  const activity: ExpressionSpecification = ['>=', field, Math.max(1, min)]
  if (!minPlaces) return activity
  return ['all', activity, ['>=', destinations, minPlaces]]
}

export function streetLayers(
  id: string,
  min: number,
  minPlaces = 0,
  by: StreetMeasure = 'local',
): LayerSpecification[] {
  const { order, color, width } = streetStyle(by)
  const visible = streetFilter(min, false, minPlaces, by)
  const highlight = (level: number): FilterSpecification => [
    'all',
    by !== 'places',
    visible,
    ['>=', ['get', 'main'], level],
  ]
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
      filter: streetFilter(min, true, minPlaces, by),
      paint: {
        'line-color': '#818996',
        'line-dasharray': [2, 2],
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 16, 3],
      },
    },
    {
      ...base,
      id: id + '-outline',
      filter: highlight(1),
      paint: {
        'line-color': mainStreetColor,
        'line-width': [
          'interpolate',
          ['linear'],
          ['zoom'],
          12,
          4.8,
          15,
          8.8,
          18,
          14,
        ],
      },
    },
    {
      ...base,
      id,
      filter: visible,
      layout: { ...base.layout, 'line-sort-key': order },
      paint: {
        'line-color': color,
        'line-width': width,
        'line-opacity': 0.9,
      },
    },
    {
      id: id + '-names',
      type: 'symbol',
      source: id,
      'source-layer': 'streets',
      minzoom: 13,
      filter: highlight(2),
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 12, 16, 15],
        'text-anchor': 'bottom',
        'text-offset': [0, -0.5],
        'text-max-width': 16,
        'text-padding': 6,
        'symbol-sort-key': ['-', 0, ['get', 'score']],
      },
      paint: {
        'text-color': mainStreetColor,
        'text-halo-color': '#ffffff',
        'text-halo-width': 2.5,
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

export function streetSummary(score: number, lang: Language, local = false) {
  const bg = lang === 'bg'
  const bands = local ? footfallBands : cityBands
  const band = [...bands].reverse().find((b) => b.min <= score)
  if (!band || !score)
    return {
      label: bg ? 'Недостатъчно данни' : 'Insufficient data',
      color: '#818996',
    }
  const title =
    band === cityPeak ? (bg ? 'Пик' : 'Peak') : say(band.title, lang)
  return {
    label: title + (local ? '' : ' · ' + score + '/100'),
    color: band.color,
  }
}

export type StreetSection = {
  id: number
  name: string
  main: boolean
  center: [number, number]
  score: number
  local: number
  density: number
  corridor: number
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
    main: p.main > 0,
    center,
    score: p.score,
    local: p.local,
    density: p.density,
    corridor: p.corridor,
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
