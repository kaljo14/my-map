import type {
  LayerSpecification,
  MapGeoJSONFeature,
  FilterSpecification,
  ExpressionSpecification,
} from 'maplibre-gl'
import { streetLayers } from './streetFootfall'
import type { Language } from '@/language'
import {
  collisions,
  collisionColors,
  collisionBreaks,
  details,
  kinds,
  say,
  type IntelFilters,
  type VectorKey,
} from './intelligence'

export const sourceId = (key: string) => 'intel-' + key
export function geometryFilter(
  f: IntelFilters,
  id: string,
): FilterSpecification {
  const filter: ExpressionSpecification[] = [
    ['==', ['geometry-type'], id.endsWith('-points') ? 'Point' : 'Polygon'],
  ]
  if (f.destination !== 'all')
    filter.push(['==', ['get', 'kind'], f.destination])
  if (f.geometry !== 'both')
    filter.push([
      '==',
      ['geometry-type'],
      f.geometry === 'areas' ? 'Polygon' : 'Point',
    ])
  return ['all', ...filter]
}
export function collisionPaint(f: IntelFilters): ExpressionSpecification {
  return [
    'step',
    ['get', f.collision],
    collisionColors[0]!,
    ...collisionBreaks.slice(1).flatMap((b, i) => [b, collisionColors[i + 1]!]),
  ]
}
export function featureLayers(
  key: VectorKey,
  filters: IntelFilters,
): LayerSpecification[] {
  const { zoom: minzoom } = details[key]
  const source = sourceId(key)
  const base = { source, minzoom, id: source }
  switch (key) {
    case 'StreetFootfall':
      return streetLayers(
        source,
        filters.footfall,
        filters.minPlaces,
        filters.byPlaces,
      )
    case 'Destinations': {
      const filter = geometryFilter(filters, source)
      return [
        {
          ...base,
          type: 'fill',
          filter,
          paint: { 'fill-color': '#ee852d', 'fill-opacity': 0.53 },
        },
        {
          ...base,
          id: source + '-edge',
          type: 'line',
          filter,
          paint: { 'line-color': '#9b410b', 'line-width': 1.8 },
        },
        {
          ...base,
          id: source + '-points',
          type: 'circle',
          filter: geometryFilter(filters, source + '-points'),
          paint: {
            'circle-color': '#056ba0',
            'circle-radius': 5,
            'circle-stroke-width': 1.5,
            'circle-stroke-color': 'white',
          },
        },
      ]
    }
    case 'HeritageAreas':
      return [
        {
          ...base,
          type: 'fill',
          paint: { 'fill-color': '#975079', 'fill-opacity': 0.26 },
        },
        {
          ...base,
          id: source + '-edge',
          type: 'line',
          paint: {
            'line-color': '#9b3970',
            'line-width': 2,
            'line-dasharray': [4, 2],
          },
        },
      ]
    case 'CollisionHistory':
      return [
        {
          ...base,
          type: 'fill',
          filter: ['>', ['get', filters.collision], 0],
          paint: {
            'fill-color': collisionPaint(filters),
            'fill-opacity': 0.69,
            'fill-outline-color': '#ad6053',
          },
        },
      ]
    default:
      return [
        {
          ...base,
          type: 'circle',
          paint: {
            'circle-radius': [
              'interpolate',
              ['linear'],
              ['zoom'],
              12,
              3,
              16,
              6,
            ],
            'circle-color':
              key === 'ParkGates'
                ? ['case', ['==', ['get', 'near'], 1], '#177843', '#646b78']
                : key === 'Entrances'
                  ? '#047869'
                  : key === 'Crossings'
                    ? '#8445a9'
                    : '#bb4374',
            'circle-stroke-width': 1.5,
            'circle-stroke-color': 'white',
          },
        },
      ]
  }
}

export function asFeatures(
  key: VectorKey,
  data: unknown,
): GeoJSON.FeatureCollection {
  if (key === 'RetailCandidates') {
    const file = data as { release: string; records: unknown[][] }
    if (
      file?.release !== '2026-12-16.0' ||
      !Array.isArray(file.records) ||
      !file.records.length
    )
      throw Error('Missing candidates')
    return {
      type: 'FeatureCollection',
      features: file.records.map(
        ([x, y, id, name, kind, status, providers, licenses]) => {
          if (
            typeof x !== 'number' ||
            typeof y !== 'number' ||
            !Number.isFinite(x + y) ||
            typeof name !== 'string' ||
            typeof id !== 'string' ||
            (status !== null && status !== 'open')
          )
            throw Error('Invalid candidate')
          return {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [x, y] },
            properties: { id, name, kind, status, providers, licenses },
          }
        },
      ),
    }
  }
  const file = data as GeoJSON.FeatureCollection
  if (
    file?.type !== 'FeatureCollection' ||
    !Array.isArray(file.features) ||
    !file.features.length
  )
    throw Error('Invalid geographic layer')
  return file
}

export function featureDetails(
  key: VectorKey,
  feature: MapGeoJSONFeature,
  lang: Language,
  filter: IntelFilters,
) {
  const bg = lang === 'bg'
  const p = feature.properties
  const kind = String(p.kind)
  let title = String(p.name || say(details[key].title, lang))
  const lines: string[] = []
  let href = details[key].url
  if (typeof p.osm === 'string' && /^(way|node|relation)\/[0-9]+$/.test(p.osm))
    href = 'https://www.openstreetmap.org/' + p.osm
  switch (key) {
    case 'StreetFootfall':
      if (!p.name) title = bg ? 'Улица без име' : 'Unnamed street'
      break
    case 'Destinations': {
      const label = say(kinds[kind as keyof typeof kinds], lang)
      const point = feature.geometry.type === 'Point'
      const shape = point ? (bg ? 'Точка' : 'Point') : bg ? 'Площ' : 'Footprint'
      if (!p.name) title = label
      lines.push(label + ' · ' + shape)
      break
    }
    case 'RetailCandidates':
      lines.push(
        String(p.kind || '').replaceAll('_', ' '),
        p.status === 'open'
          ? bg
            ? 'Източникът посочва работещ обект'
            : 'Reported open by source'
          : bg
            ? 'Неизвестен статус'
            : 'Operating status unknown',
        String(p.providers),
        String(p.licenses),
        'GERS · ' + p.id,
      )
      break
    case 'CollisionHistory':
      title =
        say(collisions[filter.collision], lang) + ' · ' + p[filter.collision]
      for (const [id, n] of Object.entries(collisions))
        lines.push(say(n, lang) + ' · ' + p[id])
      lines.push(
        bg ? 'Категориите може да се застъпват.' : 'Categories can overlap.',
      )
      break
    case 'Crossings':
      if (p.detail) lines.push('OSM · crossing=' + p.detail)
      break
    case 'Entrances':
      lines.push('OSM · entrance=' + kind)
      if (p.access) lines.push('access=' + p.access)
      if (p.level) lines.push('level=' + p.level)
      break
    case 'ParkGates':
      title = (bg ? 'Вход № ' : 'Entry #') + p.records
      lines.push(
        p.boundaryM + (bg ? ' м до граница на парк' : ' m to a park boundary'),
        (bg ? 'Софияплан · парк № ' : 'SofiaPlan · park #') + p.parkIds,
      )
      break
    case 'HeritageAreas':
      title =
        kind === 'green'
          ? bg
            ? 'Зелената памет на София'
            : 'Green memory of Sofia'
          : (bg ? 'Режим Ткин-' : 'Heritage regime Ткин-') +
            (kind === '4a' ? '4а' : '4б')
      lines.push('ОП Софияплан · № ' + p.record)
  }
  return { title, lines, href }
}
