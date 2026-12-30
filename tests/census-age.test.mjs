import { register } from 'node:module'
import { mock, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import {
  createExpression,
  featureFilter,
} from '@maplibre/maplibre-gl-style-spec'
import { effectScope, nextTick, shallowRef } from 'vue'

register('./source-loader.mjs', import.meta.url)
const { censusFill, censusFilter, censusLegend, censusMetrics, censusReading } =
  await import('../src/composables/censusAge.ts')
const shown = (id, min = 0) => {
  const { filter } = featureFilter(censusFilter(id, min), 'layers[0].filter')
  return (properties) => filter({ zoom: 12 }, { type: 3, properties })
}

test('the seven census selectors use the same breakpoints as their bilingual legends', () => {
  assert.deepEqual(
    censusMetrics.map((m) => m.id),
    ['', 'youth', 'adult', 'senior', 'youthPct', 'adultPct', 'seniorPct'],
  )
  for (const metric of censusMetrics) {
    assert.ok(metric.en && metric.bg && metric.en !== metric.bg)
    const expression = createExpression(
      censusFill(metric.id),
      'layers[0].paint.fill-color',
    )
    assert.equal(expression.result, 'success')
    const legend = censusLegend(metric.id)
    const share = metric.id.endsWith('Pct')
    for (const [index, n] of metric.stops.entries()) {
      const properties = {
        population: 10000,
        [metric.field]: share ? n * 100 : n,
      }
      assert.equal(
        expression.value.evaluate({ zoom: 12 }, { type: 3, properties }),
        legend[index].color,
      )
      assert.equal(legend[index].label, share ? '≥' + n + '%' : n + '+')
    }
  }
  assert.deepEqual(censusFill('unknown'), censusFill(''))
})

test('shares use all residents as denominator, reject suppressed or inconsistent counts and retain valid zeroes', () => {
  const visible = shown('youthPct')
  for (const props of [
    {},
    { population: 20 },
    { population: 0, youth: 0 },
    { population: -1, youth: 3 },
    { population: 9, youth: 10 },
    { population: 50, youth: null },
    { population: 50, youth: -2 },
  ]) {
    assert.equal(visible(props), false)
    assert.equal(censusReading('youthPct', props, 'en-GB'), '—')
  }
  const sample = { population: 7542, youth: 837, adult: 4665, senior: 2040 }
  assert.equal(censusReading('youthPct', sample, 'en-GB'), '11.1%')
  assert.match(censusReading('youthPct', sample, 'bg-BG'), /^11,1\s*%$/)
  assert.equal(visible({ population: 50, youth: 0 }), true)
  assert.equal(shown('youth')({ population: 0, youth: 0 }), true)
  assert.equal(shown('youth')({ population: 50 }), false)
  for (const id of ['youth', 'youthPct']) {
    assert.equal(shown(id, 5000)(sample), true)
    assert.equal(shown(id, 10000)(sample), false)
  }
})

class Popup {
  setLngLat() { return this }
  setDOMContent(el) { this.el = el; return this }
  addTo(map) { map.popup = this.el.children; return this }
  once() {}
  remove() {}
}
mock.module('maplibre-gl', { namedExports: { Popup } })

async function checkCensus(t, business) {
  // The mode is read once per page load, so isolate each map's module graph.
  const vite = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)),
    configFile: false,
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const previousWindow = globalThis.window
  const previousDocument = globalThis.document
  globalThis.window = {
    location: new URL(business ? 'http://localhost/business' : 'http://localhost/map'),
    matchMedia: () => ({ matches: false }),
  }
  globalThis.document = {
    createElement: () => ({
      children: [],
      appendChild(el) { this.children.push(el.textContent) },
    }),
  }
  t.after(() => {
    globalThis.window = previousWindow
    globalThis.document = previousDocument
  })
  const { useReferenceLayers } =
    await vite.ssrLoadModule('/src/composables/useReferenceLayers.ts')
  const id = 'context-Census2021'
  const layers = new Map()
  const map = {
    getLayer: (key) => layers.get(key),
    addLayer: (layer) => layers.set(layer.id, layer),
    getStyle: () => ({ layers: [] }),
    getSource: () => undefined,
    addSource() {},
    setPaintProperty(key, attr, value) {
      layers.get(key).paint[attr] = value
    },
    setLayoutProperty() {},
    setFilter(key, filter) {
      layers.get(key).filter = filter
    },
    getContainer: () => ({ closest: () => null }),
    on(event, targets, handler) {
      if (event === 'click') this.click = handler
    },
  }
  const scope = effectScope()
  t.after(() => scope.stop())
  const state = scope.run(() =>
    useReferenceLayers(
      shallowRef(map),
      () => [],
      () => true,
    ),
  )
  state.age.value = 'adultPct'
  state.threshold.value = 5000
  await nextTick()
  state.toggle('Census2021')
  const layer = layers.get(id)
  for (const age of ['adultPct', 'senior', '']) {
    state.age.value = age
    await nextTick()
    const effective = business ? age : ''
    assert.equal(state.age.value, effective)
    assert.deepEqual(layer.paint['fill-color'], censusFill(effective))
    assert.deepEqual(layer.filter, censusFilter(effective, 5000))
    map.click({
      features: [{ properties: { population: 7542, youth: 837, adult: 4665, senior: 2040 } }],
    })
    assert.equal(map.popup.some((line) => line.startsWith('0–14 · ')), business)
    assert.equal(map.popup[1].includes('%'), effective === 'adultPct')
    assert.equal(map.popup.length, business ? (age ? 9 : 8) : 4)
    assert.equal(map.popup.at(-1), 'Eurostat GISCO ↗')
  }
  assert.equal(layers.size, 1)
}

test('ordinary maps preserve only census totals, thresholds and attribution', (t) => checkCensus(t, false))
test('business maps support age shading and breakdowns with a total threshold', (t) => checkCensus(t, true))
