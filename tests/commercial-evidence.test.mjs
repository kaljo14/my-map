import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { createServer } from 'vite'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
register('./source-loader.mjs', import.meta.url)
const { commercialNotes, offerTerms, offerLocation } = await import('../src/components/monitor/offerEvidence.ts')
const { askingSnapshot } = await import('../src/components/monitor/shopSite.ts')
const { matchListings, allowsLocalReview } = await import('../src/api/adresLocations.ts')
const { lang } = await import('../src/language.ts')
lang.value = 'en'
const now = Date.parse('2026-12-31T12:00Z')
const checked = '2026-12-31T10:00Z'
const detail = {
  source: 'imot_detail', rule: 'imot-commercial-v1', checked_at: checked, review_only: true, observation_id: '13',
  floor: { status: 'structured', value: 0 }, vat: { status: 'structured', value: 'not_charged' },
}
const street = { source: 'imot_url', kind: 'ul', name: '6 ti septemvri' }
const ad = Object.freeze({
  property_type: 'Офис', source: 'imot', lifecycle: 'active', missing_count: 0, scraped_at: checked,
  street_clue: street, commercial_evidence: detail, vat: 'unknown', area_sqm: 100, price_eur: 900,
  neighborhood: 'Център', lat: null, lng: null,
})
const review = (edits) => commercialNotes({ ...ad, commercial_evidence: { ...detail, ...edits } }, now)

test('building details keep zero, negative utility labels and date ranges distinct', () => {
  const attributes = { storeys: 8, gas: false, tec: 'local', commissioning: [1990, 1996], construction: 'brick' }
  const result = review({ attributes }).notes
  assert.deepEqual(result, ['Ad field · Ground floor', 'Ad field · VAT not charged',
    'Ad field · Building storeys 8 · Brick · Reported entry into service 1990–1996',
    'Ad field · No gas reported · Local heating listed'])
  const invalid = { ...attributes, storeys: 0, gas: 1, tec: 'active', construction: 'raw', year: 2090 }
  assert.deepEqual(review({ attributes: invalid }).notes, result.slice(0, 2))
  const disputed = review({ attributes, floor: { status: 'conflict' } }).notes.join(' ')
  assert.doesNotMatch(disputed, /storeys|Ground floor|Construction year/)
  assert.doesNotMatch(review({ attributes: { ...attributes, year: 1998 } }).notes.join(' '),
    /entry into service|Construction year/)
  lang.value = 'bg'
  try {
    assert.match(review({ attributes }).notes.join(' '), /Тухла · Посочено въвеждане в експлоатация 1990–1996/)
    assert.match(review({ attributes: { year: 2000, tec: 'no' } }).notes.join(' '), /Година на строителство 2000/)
  } finally { lang.value = 'en' }
})

test('local cross-portal hints require another source, compatible terms and one reciprocal candidate', () => {
  const a = { ...ad, offer_id: 1, commercial_evidence: null, floor: 0, url: 'https://example.test/a' }
  const b = { ...a, source: 'address', offer_id: 2, url: 'https://example.test/b' }
  assert.deepEqual(matchListings([a, b]).get('imot:1'), [b])
  assert.deepEqual(matchListings([b, a], new Set(['address:2'])).get('address:2'), [a])
  for (const change of [{ lifecycle: 'withdrawn' }, { missing_count: 1 }, { source: 'imot' }, { floor: 1 },
    { floor: null }, { vat: 'included' }, { price_usd: 900 }, { price_from: true }, { area_max_sqm: 100 },
    { commercial_evidence: detail }, { commercial_evidence: { ...detail, vat: { status: 'conflict' } } },
    { commercial_evidence: { ...detail, floor: { status: 'conflict' }, vat: { status: 'absent' } } }]) {
    assert.equal(matchListings([a, { ...b, ...change }]).size, 0)
  }
  for (const c of [{ ...b, offer_id: 3 }, { ...a, offer_id: 3, floor: 4 }]) {
    for (const list of [[c, a, b], [a, b, c], [b, c, a]]) {
      assert.equal(matchListings(list).size, 0)
      assert.equal(matchListings(list, new Set(['address:2'])).size, 0)
    }
  }
  assert.equal(allowsLocalReview({ ...a, neighborhood: 'София' }, { ...b, neighborhood: 'София' }), false)
  assert.equal(matchListings([{ ...a, vat: 'included', floor: null }, { ...b, vat: 'excluded' }]).size, 0)
})

test('a local shop list cannot replace the citywide duplicate check', () => {
  const a = { ...ad, property_type: 'Магазин', offer_id: 1, commercial_evidence: null, floor: 0 }
  const b = { ...a, property_type: 'Shop', source: 'address', offer_id: 2, url: 'https://example.test/b' }
  assert.equal(matchListings([a, b]).size, 0)
  assert.equal(matchListings([{ ...a, possible_duplicates: [] }, b]).size, 0)
  const listed = { ...a, possible_duplicates: [b] }
  assert.deepEqual(matchListings([listed, b]).get('imot:1'), [b])
  assert.equal(matchListings([listed, { ...b, possible_duplicates: [] }]).size, 0)
  assert.equal(matchListings([listed, { ...b, url: 'https://example.test/other' }]).size, 0)
  assert.equal(matchListings([listed, { ...b, vat: 'included' }]).size, 0)
})

test('conflicting positions, invalid terms and broad area labels veto review', () => {
  const a = { ...ad, commercial_evidence: null, lat: 42.7, lng: 23.3, floor: 2, offer_id: 1 }
  const b = { ...a, source: 'address', offer_id: 2, lat: 42.7002 }
  assert.ok(allowsLocalReview(a, b))
  for (const change of [{ lat: 42.71 }, { lat: null }, { lng: NaN }, { area_sqm: 101 },
    { lat: null, lng: null, hiddenPin: 'Outside the advertised neighborhood' }]) {
    assert.equal(allowsLocalReview(a, { ...b, ...change }), false)
    assert.equal(matchListings([a, { ...b, ...change }]).size, 0)
  }
  for (const change of [{ neighborhood: 'гр. Sofia' }, { area_sqm: Infinity },
    { floor: 0.5 }, { price_eur: Infinity }, { vat: 'ambiguous' }]) {
    assert.equal(allowsLocalReview({ ...a, ...change }, { ...b, ...change }), false)
  }
})

test('commercial additions are dated, translated and separate from terms, sites and pins', () => {
  const saved = askingSnapshot(ad)
  const labels = commercialNotes(ad, now)
  assert.equal(labels.street, street)
  assert.ok(labels.checked)
  assert.deepEqual(labels.notes, ['Ad field · Ground floor', 'Ad field · VAT not charged'])
  assert.equal(offerTerms(ad, true), 'VAT unknown')
  assert.equal(offerLocation(ad), 'Neighborhood only')
  assert.deepEqual(askingSnapshot(ad), saved)
  assert.equal(saved.vat, 'unknown')
  lang.value = 'bg'
  try {
    assert.deepEqual(review({ floor: { status: 'text', value: 0 } }).notes,
      ['Описание в обявата · Партер', 'Поле в обявата · Не се начислява ДДС'])
  } finally { lang.value = 'en' }
})

test('do not duplicate known values or present conflicting or malformed evidence as facts', () => {
  assert.deepEqual(commercialNotes({ ...ad, floor: 2, vat: 'included' }, now).notes,
    ['Conflicting floors', 'Conflicting VAT terms'])
  assert.deepEqual(review({ floor: { status: 'conflict' }, vat: { status: 'ambiguous' } }).notes, ['Conflicting floors'])
  assert.deepEqual(review({ floor: { status: 'structured', value: false }, vat: { status: 'structured', value: 'false' } }).notes, [])
  assert.deepEqual(commercialNotes({ ...ad, floor: 0 }, now).notes, ['Ad field · VAT not charged'])
})

test('stale or different listing context cannot display the detail', () => {
  for (const changes of [{ source: 'home2u' }, { lifecycle: 'withdrawn' }, { property_type: 'House' },
    { missing_count: 1 }, { lat: 42, lng: 23 }]) assert.equal(commercialNotes({ ...ad, ...changes }, now), undefined)
  for (const changes of [{ checked_at: '2026-12-22' }, { checked_at: '2027-01-01' }, { checked_at: 'bad' },
    { rule: 'something-else' }, { source: 'other' }, { review_only: false }]) assert.deepEqual(review(changes), { street })
  assert.deepEqual(commercialNotes({ ...ad, scraped_at: '2026-12-12' }, now), { street })
  assert.deepEqual(commercialNotes({ ...ad, commercial_evidence: null }, now), { street })
})

test('direct street names are optional and numbers need district registry support', () => {
  assert.equal(review({ street_label: 'ул. 6-ти септември' }).direct, 'ул. 6-ти септември')
  assert.equal(review({ street_label: 'ул. Панорама №27' }).direct, undefined)
  const numbered = (dataset) => commercialNotes({
    ...ad, street_clue: null,
    commercial_evidence: { ...detail, street_label: 'ул. 328', street_dataset: dataset },
  }, now)
  assert.equal(numbered().direct, undefined)
  assert.equal(numbered('test-set').direct, 'ул. 328')
  for (const street_label of ['ул. Случайна', 'бул. 6-ти септември', 'ул. 328']) {
    const mismatch = review({ street_label, street_dataset: street_label === 'ул. 328' ? 'set' : undefined })
    assert.equal(mismatch.direct, undefined)
    assert.equal(mismatch.street, undefined)
  }
  for (const name of ['88', 'test 88', 'a', 'unknown #', 'a'.repeat(66)]) {
    assert.equal(commercialNotes({ ...ad, street_clue: { ...street, name } }, now).street, undefined)
  }
  assert.equal(offerLocation(ad), 'Neighborhood only')
})

test('a direct street alone still shows the date of the property check, only on the current detail', async t => {
  const vite = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)),
    configFile: false,
    plugins: [vue()],
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const { default: Evidence } = await vite.ssrLoadModule('/src/components/monitor/OfferEvidence.vue')
  const { lang } = await vite.ssrLoadModule('/src/language.ts')
  const { sofiaDate } = await vite.ssrLoadModule('/src/api/adresLocations.ts')
  const offer = { ...ad, floor: 0, scraped_at: '2026-12-30T12:00Z',
    commercial_evidence: { ...detail, vat: { status: 'absent' }, street_label: 'ул. 6-ти септември' } }
  const render = (edits = {}) => renderToString(createSSRApp(Evidence, {
    offer, sale: false, market: { clocks: {}, scan_status: {} }, detail: true, now, ...edits,
  }))
  for (const locale of ['en', 'bg']) {
    lang.value = locale
    const visible = await render()
    assert.ok(visible.includes(sofiaDate(checked)))
    assert.match(visible, /ул\. 6-ти септември/)
    for (const edits of [{ detail: false }, { oblast: true }, { now: now + 8 * 86400_000 }]) {
      const hidden = await render(edits)
      assert.doesNotMatch(hidden, /ул\. 6-ти септември/)
      assert.ok(!hidden.includes(sofiaDate(checked)))
    }
  }
})
