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
mock.module('maplibre-gl', { namedExports: { Popup } })
const { metroZoneToggle } = await import('../src/composables/metroZones.ts')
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
  const twelve = metroZoneToggle(1200)
  const eight = metroZoneToggle(800)
  const planning = metroZoneToggle('all')
  twelve.toggle(map)
  assert.equal(twelve.show.value || eight.show.value, true)
  assert.equal(planning.show.value, false)
  assert.deepEqual(map.layers.filter(l => l.layout.visibility === 'visible').map(l => l.id), [
    'transport-metro-access-1200m-fill', 'transport-metro-access-1200m-outline',
  ])
  eight.toggle(map)
  planning.toggle(map)
  assert.equal(planning.show.value, true)
  assert.equal(Object.keys(map.sources).length, 1)
  assert.equal(map.layers.length, 6)
  assert.deepEqual(validateStyleMin({ version: 8, sources: map.sources, layers: map.layers }), [])
  for (const layer of map.layers) {
    assert.equal(layer['source-layer'], 'sofiaplan_metro_catchments_tiles')
    assert.match(map.sources[layer.source].tiles[0], /\/sofiaplan_metro_catchments_tiles\//)
    const expression = createExpression(layer.filter, `layers[${map.layers.indexOf(layer)}].filter`)
    assert.equal(expression.result, 'success')
    const selected = [undefined, 0, '400', 800, '1200.0', 1600, 2000].filter(score =>
      expression.value.evaluate({}, { properties: { score } }))
    assert.deepEqual(selected, layer.id.includes('1200m') ? ['1200.0']
      : layer.id.includes('800m') ? [800] : ['400', 800, '1200.0', 2000])
  }
  twelve.toggle(map)
  eight.toggle(map)
  assert.equal(twelve.show.value || eight.show.value, false)
  assert.equal(planning.show.value, true)
  assert.equal(map.layers.filter(l => l.layout.visibility === 'visible').length, 2)
})

test('overlapping metro polygons report the smallest visible modelled zone in both languages', () => {
  const map = new ZoneMap()
  metroZoneToggle('all').toggle(map)
  lang.value = 'en'
  assert.match(map.click(2000, '800', 1200), /Historical metro zones.*0–800 m.*walking routes/s)
  lang.value = 'bg'
  assert.match(map.click(400, 1200, 2000), /Архивни зони.*0–400 м.*пешеходните/s)
})
