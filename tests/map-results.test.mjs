import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
register('./source-loader.mjs', import.meta.url)
const { mapResults, offerId } = await import('../src/api/mapResults.ts')

const offer = (offer_id, lng, lat, source = 'address') => ({ source, offer_id, lng, lat })
const bounds = [23.3, 42.6, 23.4, 42.7]

test('moving the viewport reuses the full inventory and excludes unplaced offers', () => {
  const rows = [offer(1, 23.3, 42.6), offer(2, 23.4, 42.7), offer(3, 23.45, 42.65), offer(4, null, null)]
  assert.deepEqual(mapResults(rows, bounds), rows.slice(0, 2))
  assert.deepEqual(mapResults(rows, [23.41, 42.6, 23.5, 42.7]), [rows[2]])
  assert.deepEqual(mapResults(rows, bounds), rows.slice(0, 2))
  assert.equal(rows.length, 4)
})

test('coincident listings stay together, followed by nearby offers in geographic distance order', () => {
  const rows = [
    offer(1, 23.35, 42.66), offer(1, 23.35, 42.65, 'imot'),
    offer(2, 23.362, 42.65), offer(3, 23.35, 42.65), offer(4, 23.6, 42.65),
  ]
  const pick = { center: [23.35, 42.65], ids: new Set(['imot:1', 'address:3', 'address:4']) }
  assert.deepEqual(mapResults(rows, bounds, pick).map(offerId),
    ['imot:1', 'address:3', 'address:2', 'address:1'])
  assert.deepEqual(mapResults(rows, bounds), rows.slice(0, 4))
})

test('bounds use the resolved building position and preserve the original listing', () => {
  const resolved = { ...offer(1, 23.9, 42.8), resolution: { building_id: 'a', lng: 23.33, lat: 42.62 } }
  assert.equal(mapResults([resolved], bounds)[0], resolved)
  assert.equal(resolved.lng, 23.9)
})
