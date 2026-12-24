import { offerHit } from './mapHits'
import { mdiSubwayVariant } from '@mdi/js'
import { ref, watch, type ShallowRef } from 'vue'
import type { GeoJSONSource, Map as LibreMap } from 'maplibre-gl'
import { lang } from '@/language'
import { stationName } from '@/data/metro/stationNames'
import { stationAt, stationLayer as layer, stationLabels, useMetroPopup } from './metroPopup'
import { badgeKey, badgeLayout } from './mapBadges'
import { groupStops, METRO_COLORS, METRO_LINES, refreshWhileVisible, service } from './metroService'
export { METRO_LINES }

const badges = {
  ...Object.fromEntries(Object.entries(METRO_COLORS).map(([line, color]) => [
    line, { path: mdiSubwayVariant, color: line === 'M4' ? '#AC7600' : color },
  ])),
  other: { path: mdiSubwayVariant, color: '#566371' },
}
const source = 'metro-stops'

export function useMetroStops(mapRef: ShallowRef<LibreMap | null>) {
  const showMetroStops = ref(false)
  const activeStopLines = ref([...METRO_LINES])
  const popup = useMetroPopup()
  refreshWhileVisible(showMetroStops)

  watch([mapRef, showMetroStops, service], ([map, show, snapshot], _, cleanup) => {
    if (!map || !show || !snapshot) return
    let stations: ReturnType<typeof groupStops> = []
    function sync() {
      if (!map || !snapshot) return
      stations = groupStops(snapshot, activeStopLines.value)
      const data: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: stations.map(({ id, line, name, coordinates }) => ({
          type: 'Feature', properties: { id, line, name: stationName(name, lang.value) },
          geometry: { type: 'Point', coordinates },
        })),
      }
      const existing = map.getSource<GeoJSONSource>(source)
      if (existing) existing.setData(data)
      else map.addSource(source, { type: 'geojson', data })
      if (!map.getLayer(layer)) map.addLayer({
        id: layer, type: 'symbol', source,
        layout: {
          ...badgeLayout(map, 'metro-', badges, badgeKey('line', badges)), visibility: 'visible',
          'icon-allow-overlap': ['step', ['zoom'], false, 13, true],
        },
      })
      // MapLibre places symbols from the top layer down. Reserve every
      // station icon before placing names, especially at interchanges.
      if (!map.getLayer(stationLabels)) map.addLayer({
        id: stationLabels, type: 'symbol', source, minzoom: 12,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-max-width': 12,
          'text-variable-anchor': ['top', 'bottom', 'right', 'left'], 'text-radial-offset': 1.1,
        },
        paint: { 'text-color': '#172033', 'text-halo-color': '#fff', 'text-halo-width': 1.8 },
      }, layer)
    }
    sync()
    const unwatch = watch(activeStopLines, () => { popup.close(); sync() })
    const translate = watch(lang, sync)
    const events = [
      map.on('style.load', sync),
      map.on('click', event => {
        const id = stationAt(map, event.point)
        const station = stations.find(s => s.id === id)
        if (station) offerHit(map, event, 100, stationName(station.name, lang.value),
          () => void popup.show(map, station.coordinates, snapshot, station.lines, station))
      }),
      map.on('mouseenter', [layer, stationLabels], () => { map.getCanvas().style.cursor = 'pointer' }),
      map.on('mouseleave', [layer, stationLabels], () => { map.getCanvas().style.cursor = '' }),
    ]
    cleanup(() => {
      unwatch()
      translate()
      popup.close()
      events.forEach(event => event.unsubscribe())
      if (map.getLayer(stationLabels)) map.removeLayer(stationLabels)
      if (map.getLayer(layer)) map.removeLayer(layer)
      if (map.getSource(source)) map.removeSource(source)
    })
  }, { flush: 'sync' })

  function toggleMetroStops() { showMetroStops.value = !showMetroStops.value }
  function toggleStopLine(line: string) {
    const lines = activeStopLines.value
    activeStopLines.value = lines.includes(line) ? lines.filter(l => l !== line) : [...lines, line]
  }
  return { detail: popup.detail, showMetroStops, activeStopLines, METRO_LINES, toggleMetroStops, toggleStopLine }
}
