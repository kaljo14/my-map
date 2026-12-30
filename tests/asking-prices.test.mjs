import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
register('./source-loader.mjs', import.meta.url)
const { askingPrices, offerHref, priceKinds, priceSnapshot, readAskingPrices } = await import('../src/composables/askingPrices.ts')
const { snapshotFields, analyticsCsv } = await import('../src/api/analytics.ts')

test('the asking map defaults to all types and opens offers without a type filter', () => {
  assert.equal(askingPrices.kind, '')
  assert.equal(priceKinds[0], '')
  assert.ok(priceKinds.includes('1-bedroom apartment'))
  assert.ok(priceKinds.includes('Office'))
  for (const kind of ['', 'invalid']) {
    readAskingPrices('sale', kind, 'unknown', 'median')
    assert.equal(askingPrices.kind, '')
    const link = new URL(offerHref('Лозенец', 'imot:15'), 'https://example.test')
    assert.equal(link.searchParams.has('type'), false)
    assert.equal(link.searchParams.get('market'), 'sale')
  }
})

test('a saved map keeps rent, type, VAT and metric independent of the listing filters', () => {
  readAskingPrices('rent', 'Office', 'excluded', 'count')
  assert.equal(askingPrices.metric, 'count')
  const link = new URL(offerHref('Младост 1', 'address:31'), 'https://example.test')
  assert.equal(link.pathname, '/monitor/inventory')
  assert.equal(link.searchParams.get('type'), 'Office')
  assert.equal(link.searchParams.get('district'), 'Младост 1')
  assert.equal(link.searchParams.get('vat'), 'excluded')
  assert.equal(link.searchParams.get('offer'), 'address:31')
  assert.equal(link.searchParams.get('market'), 'rent')
  readAskingPrices('bogus', 'invalid', 'combined', 'old')
  assert.equal(askingPrices.sale, true)
  assert.equal(askingPrices.metric, 'median')
  assert.equal(askingPrices.kind, '')
  assert.equal(askingPrices.vat, 'unknown')
  assert.match(offerHref('Лозенец', 'imot:15'), /market=sale/)
})

test('district cards preserve unpinned offers and suppress low samples or malformed ranges', () => {
  const row = n => ({
    name: 'Лозенец', n, unpinned: n, members: Array.from({length: n}, (_, i) => 'imot:' + (i + 1)),
    median: 10, low: 5, high: 12, portals: ['imot'], latest: '2026-12-19T13:00:00Z', oldest: '2026-12-19T13:00:00Z',
  })
  const read = district => priceSnapshot({version:'test',districts:[district],portals:[{source:'imot',state:'current'}]}).districts[0]
  assert.equal(read(row(10)).median, 10)
  assert.equal(read(row(10)).count, 10)
  assert.equal(read(row(10)).unpinned, 10)
  const small = read(row(9))
  assert.deepEqual([small.median, small.low, small.high], [null, null, null])
  assert.equal(read({...row(10), high: null}).median, null)
  assert.equal(read({...row(10), high: 9}).median, null)
  assert.throws(() => read({...row(10), portals: ['address']}))
  assert.throws(() => read({...row(10), members: []}))
  assert.throws(() => priceSnapshot({}))
})

test('small daily snapshot rates stay hidden in monitor charts and exports', () => {
  const rate = { day: '2026-12-19', active: 12, median: 251, n: 9 }
  assert.equal(snapshotFields({...rate,n:10}).median,251)
  assert.equal(snapshotFields(rate).median,null)
  assert.doesNotMatch(analyticsCsv([rate], true), /251/)
  assert.doesNotMatch(analyticsCsv([{...rate,...snapshotFields(rate)}], true), /251/)
})
