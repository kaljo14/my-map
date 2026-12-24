import { register } from 'node:module'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
register('./source-loader.mjs', import.meta.url)
class Popup {
  constructor(options) { this.options = options }
  setLngLat(point) { this.point = point; return this }
  setDOMContent(el) { this.el = el; return this }
  addTo(map) { map.popup = this; return this }
  once(event, callback) { if (event === 'close') this.close = callback }
  remove() { this.close() }
}
mock.module('maplibre-gl', { defaultExport: { Popup } })
const { stationAt, useMetroPopup, segmentLines, lineDetails } = await import('../src/composables/metroPopup.ts')
const { stationName } = await import('../src/data/metro/stationNames.ts')

const stop = (line, id, name) => ({ properties: { line, stop_id: id, stop_name: name } })
const snapshot = { features: [
  stop('M1', 'M16', 'БИЗНЕС ПАРК'), stop('M4', 'M23', 'ЛЕТИЩЕ СОФИЯ'),
  stop('M1', 'M2', 'ЛЮЛИН'), stop('M4', 'M2', 'ЛЮЛИН'),
  stop('M1', 'M1', 'СЛИВНИЦА'), stop('M4', 'M1', 'СЛИВНИЦА'),
] }

test('station names follow the selected language and preserve unknown feed names', () => {
  assert.equal(stationName('ХАН КУБРАТ', 'bg'), 'Хан Кубрат')
  assert.equal(stationName('ХАН КУБРАТ', 'en'), 'Han Kubrat')
  assert.equal(stationName('Орлов мост', 'en'), 'Orlov most')
  assert.equal(stationName('Ново име', 'en'), 'Ново име')
})

test('line cards get endpoints from the correct line in an unordered snapshot', () => {
  assert.deepEqual(lineDetails(snapshot, 'M1'),
    { line: 'M1', count: 3, start: 'СЛИВНИЦА', end: 'БИЗНЕС ПАРК' })
  assert.equal(lineDetails(snapshot, 'M4').end, 'ЛЕТИЩЕ СОФИЯ')
  assert.equal(lineDetails(snapshot, 'M2').start, undefined)
  assert.deepEqual(segmentLines('M4', true, ['M4', 'M1']), ['M1', 'M4'])
  assert.deepEqual(segmentLines('M4', true, ['M4']), ['M4'])
  assert.deepEqual(segmentLines('M1', false, ['M1', 'M4']), ['M1'])
})

test('exact marker or label hits win before nearby touch targets and hidden layers', () => {
  const point = { x: 0, y: 0, dist: xy => Math.hypot(...xy) }
  const marker = (id, x) => ({ properties: { id }, geometry: { type: 'Point', coordinates: [x, 0] } })
  const hits = [marker('far', 28), marker('other', 21), marker('near', 14)]
  const map = { getLayer: () => true, project: p => p,
    queryRenderedFeatures: p => Array.isArray(p) ? hits : [] }
  globalThis.window = { matchMedia: () => ({ matches: true }) }
  assert.equal(stationAt(map, point), 'near')
  globalThis.window.matchMedia = () => ({ matches: false })
  assert.equal(stationAt(map, point), undefined)
  map.queryRenderedFeatures = () => [marker('exact', 0)]
  assert.equal(stationAt(map, point), 'exact')
  map.getLayer = () => undefined
  assert.equal(stationAt(map, point), undefined)
})

test('markers at an interchange beat overlapping labels, and labels can still be clicked', () => {
  const point = { dist: p => p[0] }
  const feature = (id, x) => ({ properties: { id }, geometry: { type: 'Point', coordinates: [x, 0] } })
  const icons = [feature('M8', 8), feature('M308', 1)]
  const map = { getLayer: () => true, project: p => p,
    queryRenderedFeatures: (_, options) => options.layers[0] === 'metro-stops-layer'
      ? icons : [feature('M8', 30)] }
  assert.equal(stationAt(map, point), 'M308')
  icons.length = 0
  assert.equal(stationAt(map, point), 'M8')
})

test('a station card anchors at its stop, keeps both routes, and cancels pending opens', async () => {
  globalThis.window = { matchMedia: () => ({ matches: true }) }
  globalThis.document = { createElement: () => ({}) }
  const map = { getContainer: () => ({ clientHeight: 620, closest: () => null }),
    easeTo(options) { this.camera = options } }
  const station = { id: 'M2', name: 'ЛЮЛИН', lines: ['M1','M4'], coordinates: [23.256783,42.718605] }
  const card = useMetroPopup()
  const show = () => card.show(map, station.coordinates, snapshot, station.lines, station)
  const pending = show()
  card.close()
  await pending
  assert.equal(map.popup, undefined)
  await show()
  assert.equal(card.detail.value.station.name, 'ЛЮЛИН')
  assert.equal(card.detail.value.routes.length, 2)
  assert.equal(map.popup.options.className, 'metro-service-popup')
  assert.equal(map.popup.el, card.detail.value.target)
  assert.deepEqual(map.popup.point, station.coordinates)
  assert.deepEqual(map.camera.center, station.coordinates)
  map.popup.remove()
  assert.equal(card.detail.value, undefined)
})
