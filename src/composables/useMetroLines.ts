import { ref, watch, type ShallowRef } from 'vue'
import maplibregl, { type Map as LibreMap, type ExpressionSpecification } from 'maplibre-gl'
import TilesAPI from '@/api/tiles'
import { METRO_COLORS, METRO_LINES, refreshWhileVisible, service, serviceLabel } from './metroService'
export { METRO_LINES }

export function useMetroLines(mapRef: ShallowRef<LibreMap | null>) {
  const showMetroVector = ref(false)
  const activeMetroLines = ref([...METRO_LINES])
  refreshWhileVisible(showMetroVector)

  watch([mapRef, showMetroVector, service], ([map, show, snapshot], _, cleanup) => {
    if (!map || !show || !snapshot) return
    const version = snapshot.features[0]?.properties.revision || ''
    const layers = METRO_LINES.map(id => 'metro-line-' + id + '-layer')
    const sources = new Set<string>()
    let popup: maplibregl.Popup | undefined
    function sync() {
      if (!map) return
      const active = activeMetroLines.value
      const both = active.includes('M1') && active.includes('M4')
      const before = ['metro-stops-layer', 'metro-plans-building'].find(id => map.getLayer(id))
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
    const unwatch = watch(activeMetroLines, () => { popup?.remove(); sync() })
    const events = [
      map.on('style.load', sync),
      map.on('click', layers, event => {
        if (map.getLayer('metro-stops-layer') &&
          map.queryRenderedFeatures(event.point, { layers: ['metro-stops-layer'] }).length) return
        const line = event.features?.[0]?.sourceLayer?.replace('metro_line_', '')
        if (!line || !METRO_LINES.includes(line)) return
        popup?.remove()
        popup = new maplibregl.Popup().setLngLat(event.lngLat)
          .setText(line + ' · ' + serviceLabel.value).addTo(map)
      }),
      map.on('mouseenter', layers, () => { map.getCanvas().style.cursor = 'pointer' }),
      map.on('mouseleave', layers, () => { map.getCanvas().style.cursor = '' }),
    ]
    cleanup(() => {
      unwatch()
      popup?.remove()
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

  return { showMetroVector, toggleMetroVector, activeMetroLines, toggleMetroLine, METRO_LINES, METRO_COLORS, serviceLabel }
}
