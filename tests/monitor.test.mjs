import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
register('./source-loader.mjs', import.meta.url)
const { eventType, changes, matches, defaults, inPeriod, key } = await import('../src/api/monitor.ts')

test('compare like-for-like prices and separate multiple transitions', () => {
  const before = { price_eur: '1000', vat: 'included', floor: 0 }
  const after = { ...before, price_eur: '900', floor: 1 }
  const e = { kind: 'price_changed', before, after }
  assert.equal(eventType(e), 'cut')
  assert.equal(eventType({ ...e, before: after, after: before }), 'increase')
  for (const field of [{ vat: 'excluded' }, { price_from: true }, { price_eur: null }, { currency: 'BGN' }])
    assert.equal(eventType({ ...e, after: { ...after, ...field } }), 'price_changed')
  assert.deepEqual(changes({ ...e, kind: 'terms_changed' }), ['floor · 0 → 1'])
  assert.equal(eventType({ ...e, kind: 'relisted' }), 'relisted')
  assert.equal(eventType({ ...e, kind: 'withdrawn', after: null }), 'withdrawn')
})
test('Sofia date boundaries, visit cutoff and rolling periods', () => {
  const now = Date.parse('2026-07-02T02:00:00Z')
  const at = '2026-07-01T21:00:00Z'
  assert(inPeriod(at, 'today', now))
  assert(!inPeriod('2026-07-01T20:59:59Z', 'today', now))
  assert(inPeriod(at, 'custom', now, 0, '2026-07-02', '2026-07-02'))
  assert(!inPeriod(at, 'visit', now, Date.parse(at)))
  assert(inPeriod(at, 'visit', now, 0))
  assert(!inPeriod(at, '1', now + 86400000))
})
test('inventory includes unplaced and missing listings and respects portal identity', () => {
  const o = { source: 'address', offer_id: 34, area_sqm: 20, area_max_sqm: 55, missing_count: 1 }
  assert.notEqual(key(o), key({ ...o, source: 'home2u' }))
  assert(matches(o, defaults()))
  assert(matches(o, { ...defaults(), location: 'none', min: 50 }))
  assert(!matches(o, { ...defaults(), location: 'mapped' }))
  assert(!matches(o, { ...defaults(), max: 1000 }))
})
test('saved areas only match coordinates inside the polygon', () => {
  const f = {
    ...defaults(),
    polygon: [
      [23, 42],
      [24, 42],
      [24, 43],
      [23, 43],
    ],
  }
  assert(matches({ lat: 42.7, lng: 23.32 }, f))
  assert(!matches({ lat: 43.1, lng: 23.32 }, f))
  assert(!matches({ lat: null, lng: null }, f))
})
