import * as maplibregl from 'maplibre-gl'
import { type Map as LibreMap, type Point, type LngLatLike } from 'maplibre-gl'
import { nextTick, shallowRef } from 'vue'
import { METRO_LINES, type groupStops } from './metroService'
import type { MetroStopFeatureCollection } from '@/api/metro'

export const stationLayer = 'metro-stops-layer'
export const stationLabels = 'metro-stops-labels'
type Station = ReturnType<typeof groupStops>[number]

// MapLibre fires a listener for each layer at the click. Use the same hit
// test everywhere, including at the junctions where projects meet stations.
export function stationAt(map: LibreMap, point: Point) {
  if (!map.getLayer(stationLayer)) return
  const options = { layers: [stationLayer] }
  const icons = map.queryRenderedFeatures(point, options)
  const distanceTo = (feature: typeof icons[number]) => feature.geometry.type === 'Point'
    ? point.dist(map.project(feature.geometry.coordinates as [number, number])) : Infinity
  if (icons.length) {
    const closest = icons.reduce((a, b) => distanceTo(a) <= distanceTo(b) ? a : b)
    return closest.properties.id as string
  }
  if (map.getLayer(stationLabels)) {
    const label = map.queryRenderedFeatures(point, { layers: [stationLabels] })[0]
    if (label) return label.properties.id as string
  }
  // The badge can be as small as 14 px. Extend its touch target without
  // selecting a hidden station or an arbitrary stop on the other track.
  const touch = window.matchMedia('(pointer: coarse)').matches
  const pad = touch ? 14 : 4
  let nearest: string | undefined
  let distance = touch ? 22 : 12
  for (const feature of map.queryRenderedFeatures(
    [[point.x - pad, point.y - pad], [point.x + pad, point.y + pad]], options,
  )) {
    const d = distanceTo(feature)
    if (d < distance) {
      nearest = feature.properties.id
      distance = d
    }
  }
  return nearest
}

// The stops response is alphabetical. Use the terminals of the reviewed
// service, resolving names from the active snapshot only.
const terminals: Record<string, [string, string]> = {
  M1: ['M1', 'M16'], M2: ['M0', 'M212'], M3: ['M302', 'M318'], M4: ['M1', 'M23'],
}

export function lineDetails(snapshot: MetroStopFeatureCollection, line: string) {
  const members = snapshot.features.filter(f => f.properties.line === line)
  const [start, end] = (terminals[line] ?? []).map(id =>
    members.find(f => f.properties.stop_id === id)?.properties.stop_name)
  return { line, count: members.length, start, end }
}

export function segmentLines(line: string, shared: boolean, enabled: string[]) {
  const candidates = shared && (line === 'M1' || line === 'M4') ? ['M1', 'M4'] : [line]
  return candidates.filter(id => METRO_LINES.includes(id) && enabled.includes(id))
}

export type MetroDetail = {
  target: HTMLElement
  station?: Station
  routes: ReturnType<typeof lineDetails>[]
  mobile: boolean
}

export function useMetroPopup() {
  let popup: maplibregl.Popup | undefined
  const detail = shallowRef<MetroDetail>()
  function close() {
    popup?.remove()
    popup = undefined
    detail.value = undefined
  }
  async function show(map: LibreMap, location: LngLatLike, snapshot: MetroStopFeatureCollection,
    lines: string[], station?: Station) {
    close()
    const target = document.createElement('div')
    const mobile = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches
    detail.value = { target, mobile, station, routes: lines.map(line => lineDetails(snapshot, line)) }
    await nextTick() // Render the translated card before MapLibre measures it.
    if (detail.value?.target !== target) return
    const container = map.getContainer()
    const dock = container.closest('.content-wrapper')?.querySelector('.dock.open')
    if (mobile) {
      // Leave space for the attribution and bottom navigation below the pin.
      map.easeTo({ center: location, offset: [0, Math.min(120, container.clientHeight * 0.18)] })
    }
    popup = new maplibregl.Popup({
      padding: { left: !mobile && dock ? dock.clientWidth + 24 : 0 },
      className: 'metro-service-popup', maxWidth: 'min(300px, 85vw)', offset: 14, focusAfterOpen: false,
    }).setLngLat(location).setDOMContent(target).addTo(map)
    popup.once('close', () => { detail.value = undefined; popup = undefined })
  }
  return { show, close, detail }
}
