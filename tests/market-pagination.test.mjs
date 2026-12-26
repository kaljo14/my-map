import assert from 'node:assert/strict'
import { register } from 'node:module'
import { test } from 'node:test'

register('./source-loader.mjs', import.meta.url)
const { applyMarketCursor, mergeMarketPage } =
  await import('../src/api/marketPagination.ts')

test('a compound cursor replaces stale fields without dropping the market filters', () => {
  const params = new URLSearchParams(
    'region=oblast&type=Houses&after_id=1&after_id=2',
  )
  const original = params.toString()
  applyMarketCursor(params)
  applyMarketCursor(params, null)
  assert.equal(params.toString(), original)
  const cursor = {
    after_id: '0',
    after_source: 'imot',
    after_at: '2026-03-29T04:30:00+03:00',
  }
  applyMarketCursor(params, cursor)
  assert.deepEqual(
    [...params],
    [['region', 'oblast'], ['type', 'Houses'], ...Object.entries(cursor)],
  )
})

test('overlapping pages preserve positions, replace stale rows and keep portal identities separate', () => {
  const first = { source: 'address', offer_id: 7, price_eur: 600 }
  const otherPortal = { source: 'imot', offer_id: 7 }
  const updated = { ...first, price_eur: 550 }
  const added = { source: 'address', offer_id: 8 }
  const previous = {
    offers: [first, otherPortal],
    events: [{ id: 'a', amount: 10 }, { id: 'b' }],
    next_event: { after_id: 'b' },
    active: 2,
  }
  const next = {
    offers: [added, updated],
    events: [{ id: 'c' }, { id: 'a', amount: 20 }],
    next_offer: { after_id: '8' },
    active: 3,
  }
  const original = structuredClone([previous, next])
  const merged = mergeMarketPage(previous, next, 'offers-and-events')
  assert.deepEqual(merged, {
    ...next,
    offers: [updated, otherPortal, added],
    events: [{ id: 'a', amount: 20 }, { id: 'b' }, { id: 'c' }],
  })
  assert.deepEqual([previous, next], original)
})

test('offers-only requests keep the latest event snapshot and first pages pass through', () => {
  const previous = {
    offers: [{ source: 'imot', offer_id: 1 }],
    events: [{ id: 'old' }],
  }
  const next = { offers: [], events: [{ id: 'latest' }] }
  assert.equal(mergeMarketPage(undefined, next, 'offers'), next)
  assert.deepEqual(mergeMarketPage(previous, next, 'offers'), {
    offers: previous.offers,
    events: next.events,
  })
})
