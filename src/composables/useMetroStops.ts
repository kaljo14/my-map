import { mdiSubwayVariant } from '@mdi/js'
import { ref, watch, type ShallowRef } from 'vue'
import maplibregl, { type GeoJSONSource, type Map as LibreMap } from 'maplibre-gl'
import { badgeKey, badgeLayout } from './mapBadges'
import { groupStops, METRO_COLORS, METRO_LINES, refreshWhileVisible, service, serviceLabel } from './metroService'
export { METRO_LINES }

const badges = {
  ...Object.fromEntries(Object.entries(METRO_COLORS).map(([line, color]) => [
    line, { path: mdiSubwayVariant, color: line === 'M4' ? '#AC7600' : color },
  ])),
  other: { path: mdiSubwayVariant, color: '#566371' },
}
const source = 'metro-stops'
const layer = 'metro-stops-layer'

export function useMetroStops(mapRef: ShallowRef<LibreMap | null>) {
  const showMetroStops = ref(false)
  const activeStopLines = ref([...METRO_LINES])
  refreshWhileVisible(showMetroStops)

  watch([mapRef, showMetroStops, service], ([map, show, snapshot], _, cleanup) => {
    if (!map || !show || !snapshot) return
    let popup: maplibregl.Popup | undefined
    function sync() {
      if (!map || !snapshot) return
      const data: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: groupStops(snapshot, activeStopLines.value).map(({ id, line, lines, name, coordinates }) => ({
          type: 'Feature', properties: { id, line, lines: lines.join(' / '), name },
          geometry: { type: 'Point', coordinates },
        })),
      }
      const existing = map.getSource<GeoJSONSource>(source)
      if (existing) existing.setData(data)
      else map.addSource(source, { type: 'geojson', data })
      if (!map.getLayer(layer)) map.addLayer({
        id: layer, type: 'symbol', source,
        layout: { ...badgeLayout(map, 'metro-', badges, badgeKey('line', badges)), visibility: 'visible' },
      })
    }
    sync()
    const unwatch = watch(activeStopLines, () => { popup?.remove(); sync() })
    const events = [
      map.on('style.load', sync),
      map.on('click', layer, event => {
        const p = event.features?.[0]?.properties
        if (!p) return
        popup?.remove()
        const box = document.createElement('div')
        for (const [tag, text] of [['strong', p.lines], ['div', p.name], ['small', 'ID ' + p.id + ' · ' + serviceLabel.value]] as const) {
          const element = document.createElement(tag)
          element.textContent = text
          box.append(element)
        }
        popup = new maplibregl.Popup().setLngLat(event.lngLat).setDOMContent(box).addTo(map)
      }),
      map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer' }),
      map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = '' }),
    ]
    cleanup(() => {
      unwatch()
      popup?.remove()
      events.forEach(event => event.unsubscribe())
      if (map.getLayer(layer)) map.removeLayer(layer)
      if (map.getSource(source)) map.removeSource(source)
    })
  }, { flush: 'sync' })

  function toggleMetroStops() { showMetroStops.value = !showMetroStops.value }
  function toggleStopLine(line: string) {
    const lines = activeStopLines.value
    activeStopLines.value = lines.includes(line) ? lines.filter(l => l !== line) : [...lines, line]
  }
  return { showMetroStops, activeStopLines, METRO_LINES, toggleMetroStops, toggleStopLine }
}
