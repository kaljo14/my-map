import { register } from 'node:module'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { createExpression, validateStyleMin } from '@maplibre/maplibre-gl-style-spec'

register('./source-loader.mjs', import.meta.url)
globalThis.window = { location: { origin: 'https://example.test' } }
class Popup {
  setLngLat() { return this }
  setHTML(html) { this.html = html; return this }
  addTo(map) { map.popup = this.html; return this }
  remove() {}
}
mock.module('maplibre-gl', { defaultExport: { Popup } })
const { useTransportLayers } = await import('../src/composables/useTransportLayers.ts')
const { useSofiaPlanLayers } = await import('../src/composables/useSofiaPlanLayers.ts')
const { lang } = await import('../src/language.ts')

class ZoneMap {
  sources = {}
  layers = []
  handlers = {}
  getSource(id) { return this.sources[id] }
  addSource(id, source) { this.sources[id] = source }
  getLayer(id) { return this.layers.find(layer => layer.id === id) }
  addLayer(layer) { this.layers.push(layer) }
  setLayoutProperty(id, key, value) { this.getLayer(id).layout[key] = value }
  on(event, layers, callback) {
    assert.equal(this.handlers[event], undefined)
    assert.equal(layers.length, 3)
    this.handlers[event] = callback
  }
  click(...scores) {
    this.handlers.click({ features: scores.map(score => ({ properties: { score } })) })
    return this.popup
  }
}

test('historical metro toggles select actual cumulative bands for fills and outlines', () => {
  const map = new ZoneMap()
  const transport = useTransportLayers()
  const planning = useSofiaPlanLayers()
  transport.toggleMetroAccess1200m(map)
  assert.equal(transport.showAnyTransport.value, true)
  assert.equal(planning.showAnySofiaPlan.value, false)
  assert.deepEqual(map.layers.filter(l => l.layout.visibility === 'visible').map(l => l.id), [
    'transport-metro-access-1200m-fill', 'transport-metro-access-1200m-outline',
  ])
  transport.toggleMetroAccess800m(map)
  planning.toggleMetroCatchments(map)
  assert.equal(planning.showAnySofiaPlan.value, true)
  assert.equal(Object.keys(map.sources).length, 1)
  assert.equal(map.layers.length, 6)
  assert.deepEqual(validateStyleMin({ version: 8, sources: map.sources, layers: map.layers }), [])
  for (const layer of map.layers) {
    assert.equal(layer['source-layer'], 'sofiaplan_metro_catchments_tiles')
    assert.match(map.sources[layer.source].tiles[0], /\/sofiaplan_metro_catchments_tiles\//)
    const expression = createExpression(layer.filter)
    assert.equal(expression.result, 'success')
    const selected = [undefined, 0, '400', 800, '1200.0', 1600, 2000].filter(score =>
      expression.value.evaluate({}, { properties: { score } }))
    assert.deepEqual(selected, layer.id.includes('1200m') ? ['1200.0']
      : layer.id.includes('800m') ? [800] : ['400', 800, '1200.0', 2000])
  }
  transport.toggleMetroAccess1200m(map)
  transport.toggleMetroAccess800m(map)
  assert.equal(transport.showAnyTransport.value, false)
  assert.equal(planning.showAnySofiaPlan.value, true)
  assert.equal(map.layers.filter(l => l.layout.visibility === 'visible').length, 2)
})

test('overlapping metro polygons report the smallest visible modelled zone in both languages', () => {
  const map = new ZoneMap()
  useSofiaPlanLayers().toggleMetroCatchments(map)
  lang.value = 'en'
  assert.match(map.click(2000, '800', 1200), /Historical metro zones.*0–800 m.*walking routes/s)
  lang.value = 'bg'
  assert.match(map.click(400, 1200, 2000), /Архивни зони.*0–400 м.*пешеходните/s)
})
