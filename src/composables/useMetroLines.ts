import { offerHit } from './mapHits'
import { ref, watch, type ShallowRef } from 'vue'
import type { Map as LibreMap, ExpressionSpecification } from 'maplibre-gl'
import { segmentLines, stationAt, stationLabels, stationLayer, useMetroPopup } from './metroPopup'
import TilesAPI from '@/api/tiles'
import { METRO_COLORS, METRO_LINES, refreshWhileVisible, service, serviceLabel } from './metroService'
export { METRO_LINES }

export function useMetroLines(mapRef: ShallowRef<LibreMap | null>) {
  const showMetroVector = ref(false)
  const activeMetroLines = ref([...METRO_LINES])
  const popup = useMetroPopup()
  refreshWhileVisible(showMetroVector)

  watch([mapRef, showMetroVector, service], ([map, show, snapshot], _, cleanup) => {
    if (!map || !show || !snapshot) return
    const version = snapshot.features[0]?.properties.revision || ''
    const layers = METRO_LINES.map(id => 'metro-line-' + id + '-layer')
    const sources = new Set<string>()
    function sync() {
      if (!map) return
      const active = activeMetroLines.value
      const both = active.includes('M1') && active.includes('M4')
      const before = [stationLabels, stationLayer, 'metro-plans-building'].find(id => map.getLayer(id))
      for (const line of [...METRO_LINES].reverse()) {
        const source = version ? 'metro-network' : 'metro-line-' + line
        const id = 'metro-line-' + line + '-layer'
        if (!map.getSource(source)) {
          map.addSource(source, {
            type: 'vector',
            tiles: [TilesAPI.getMetroLineTileUrlTemplate(line, version)],
            maxzoom: 14, bounds: [23.15, 42.55, 23.50, 42.75],
          })
          sources.add(source)
        }
        // Both directions of the common track run west to east in the tile.
        const side = line === 'M1' ? -2.25 : line === 'M4' ? 2.25 : 0
        const offset: ExpressionSpecification | number = both && side
          ? ['case', ['==', ['get', 'shared'], true], side, 0] : 0
        const visibility = active.includes(line) ? 'visible' : 'none'
        if (!map.getLayer(id)) {
          map.addLayer({
            id, type: 'line', source, 'source-layer': 'metro_line_' + line,
            layout: { visibility, 'line-join': 'round', 'line-cap': 'round' },
            paint: { 'line-color': METRO_COLORS[line]!, 'line-width': 4, 'line-offset': offset },
          }, before)
        } else {
          map.setPaintProperty(id, 'line-offset', offset)
          map.setLayoutProperty(id, 'visibility', visibility)
        }
      }
    }
    sync()
    const unwatch = watch(activeMetroLines, () => { popup.close(); sync() })
    const events = [
      map.on('style.load', sync),
      map.on('click', layers, event => {
        if (stationAt(map, event.point)) return
        const feature = event.features?.[0]
        const line = feature?.sourceLayer?.replace('metro_line_', '')
        if (!line || !feature) return
        const lines = segmentLines(line, feature.properties.shared === true, activeMetroLines.value)
        if (lines.length) offerHit(map, event, 60, lines.join(' / '),
          () => void popup.show(map, event.lngLat, snapshot, lines))
      }),
      map.on('mouseenter', layers, () => { map.getCanvas().style.cursor = 'pointer' }),
      map.on('mouseleave', layers, () => { map.getCanvas().style.cursor = '' }),
    ]
    cleanup(() => {
      unwatch()
      popup.close()
      events.forEach(event => event.unsubscribe())
      for (const id of layers) if (map.getLayer(id)) map.removeLayer(id)
      for (const id of sources) if (map.getSource(id)) map.removeSource(id)
    })
  }, { flush: 'sync' })

  function toggleMetroVector() { showMetroVector.value = !showMetroVector.value }
  function toggleMetroLine(line: string) {
    const lines = activeMetroLines.value
    activeMetroLines.value = lines.includes(line) ? lines.filter(l => l !== line) : [...lines, line]
  }

  return { detail: popup.detail, showMetroVector, toggleMetroVector, activeMetroLines, toggleMetroLine, METRO_LINES, METRO_COLORS, serviceLabel }
}
