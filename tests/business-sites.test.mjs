import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope } from 'vue'

register('./source-loader.mjs', import.meta.url)
globalThis.window = { location: { pathname: '/business/sites', search: '' } }
const { businessSelector } = await import('../src/businessSelector.ts')
delete globalThis.window

const {
  clone,
  freshSite,
  fromListing,
  fromOffer,
  fromSavedPin,
  latestSource,
  revision,
  usableBrief,
  visibleSeed,
  visibleSite,
} = await import('../src/components/sites/site.ts')
const { fetchSites, saveSite, SiteError } = await import('../src/components/sites/siteStore.ts')
const { fetchRates, pinRequest, rentalOptions } = await import('../src/components/sites/comparison.ts')
const { signature } = await import('../src/components/monitor/shopSite.ts')
const { useShopSites } = await import('../src/components/monitor/useShopSites.ts')
const { userProfile } = await import('../src/services/auth.ts')
const { visibleRetailListing } = await import('../src/composables/retailScope.ts')
const http = (await import('../src/api/httpClient.ts')).default
const manual = (await import('../src/api/retailListings.ts')).default
const point = { lat: 42.697, lng: 23.32 }
const date = '2026-03-16T08:00:00Z'
const shop = {
  source: 'imot',
  offer_id: 91,
  property_type: 'Магазин',
  neighborhood: 'Център',
  lifecycle: 'active',
  scraped_at: date,
}
const flat = { ...shop, property_type: 'Двустаен апартамент' }
const pin = {
  ...point,
  id: 'imot:91',
  district: shop.neighborhood,
  savedAt: date,
  signature: signature(shop),
  evidence: 'candidate',
}

function saved(offer) {
  const row = freshSite({ ...fromOffer(offer, false, []), point })
  row.revision = 1
  return row
}

test('Business sites enforce source categories before opening, archiving, comparing or saving', async (t) => {
  assert.equal(businessSelector, true)
  for (const sale of [true, false]) {
    assert.ok(visibleSeed(fromOffer(shop, sale, [])))
    assert.equal(visibleSeed(fromOffer(flat, sale, [])), false)
    assert.equal(visibleSeed(fromOffer({ ...shop, property_type: null }, sale, [])), false)
  }
  const current = saved(shop)
  const renamedFlat = saved(flat)
  renamedFlat.data.name = 'Corner'
  renamedFlat.data.stage = 'archived'
  const mixed = saved(shop)
  mixed.data.history = [renamedFlat.data.sources[0]]
  const oldShop = saved(shop)
  const oldFlat = saved(flat)
  for (const row of [oldShop, oldFlat]) delete row.data.sources[0].property_type
  const ambiguous = clone(oldFlat)
  ambiguous.data.name = 'Corner'
  const savedPin = { ...freshSite(fromSavedPin(pin)), revision: 1 }
  delete savedPin.data.sources[0].property_type
  const standalone = { ...freshSite({ name: 'Corner', point }), revision: 1 }
  const excluded = [renamedFlat, mixed, oldFlat, ambiguous]
  const included = [current, oldShop, savedPin, standalone]
  const all = [...excluded, ...included]
  t.mock.method(http, 'get', async () => Response.json({ account: 'a', result: all }))
  const post = t.mock.method(http, 'post', () => assert.fail('Unexpected write'))
  const { rows, unreadable } = await fetchSites('a')
  assert.deepEqual(
    rows.map((row) => row.id),
    included.map((row) => row.id),
  )
  assert.equal(unreadable, 0)
  assert.ok(pinRequest(rows))
  for (const row of excluded) {
    assert.equal(pinRequest([current, row]), undefined)
    assert.deepEqual(rentalOptions(row), [])
    await assert.rejects(saveSite('a', row), SiteError)
  }
  assert.equal(post.mock.calls.length, 0)
  const draft = clone(oldShop)
  draft.data.name = 'Vitosha corner'
  assert.ok(visibleSite(revision(draft, oldShop).data))
  assert.equal(oldShop.data.legacyCategory, undefined)
})

test('reused portal IDs, incompatible comparable peers and residential briefs cannot enter a site', async () => {
  const signal = new AbortController().signal
  const source = saved(shop).data.sources[0]
  await assert.rejects(latestSource(source, signal, async () => ({ offers: [flat] })))
  assert.equal((await latestSource(source, signal, async () => ({ offers: [shop] }))).property_type, 'Shop')
  const comparison = { category: 'Shop', sample: 20, rate: 10, area: 90, median: 11 }
  const load = (peer) => fetchRates([source.key], signal, async () => ({ comparison, offers: [peer] }))
  assert.deepEqual(await load(flat), ['unavailable'])
  assert.deepEqual(await load(shop), [comparison])
  const brief = (type) => ({ name: 'Centre', filters: { type }, format: 'Cafe' })
  for (const type of ['Shop', 'Офис', '']) assert.ok(usableBrief(brief(type)))
  for (const type of ['Houses', 'Studio', 'Other', 'Land']) assert.equal(usableBrief(brief(type)), false)
  assert.equal(usableBrief({ ...brief(''), format: '3-bedroom apartment' }), false)
})

test('manual retail accepts shop names and rejects explicit housing titles and refreshed housing ads', async (t) => {
  const record = { id: crypto.randomUUID(), title: 'Coffee House', ...point, updated_at: date }
  for (const title of [
    'Coffee House',
    'Shop in apartment building',
    'Студио за красота',
    'Studio 24',
    'Flat White',
    'Къща за гости',
  ]) {
    assert.ok(visibleRetailListing({ title }))
  }
  for (const title of [
    'Apartment in Sofia',
    '1-bedroom apartment',
    'Houses · Centre',
    'Продава двустаен',
    'Къща в София',
  ]) {
    assert.equal(visibleRetailListing({ title }), false)
    assert.equal(visibleSeed(fromListing({ ...record, title })), false)
  }
  assert.equal(visibleSeed(fromListing({ ...record, property_type: 'Houses' })), false)
  assert.ok(visibleRetailListing({ title: 'Apartment for sale' }, false))
  const seed = fromListing(record)
  assert.ok(visibleSeed(seed))
  t.mock.method(manual, 'getListing', async () => ({ ...record, title: 'Apartment for sale' }))
  await assert.rejects(latestSource(seed.source, new AbortController().signal))
})

test('manual map markers and sidebar counts use the same filtered records', async (t) => {
  const { useRetailListingsLayer } = await import('../src/composables/useRetailListingsLayer.ts')
  const layer = useRetailListingsLayer()
  const visible = { id: 'm1', title: 'Coffee House', ...point, is_exact: true }
  t.mock.method(manual, 'getListings', async () => [
    visible,
    { ...visible, id: 'm2', title: 'Двустаен апартамент' },
    { ...visible, id: 'm3', title: 'Residential', property_type: 'Houses' },
  ])
  let markers
  await layer.toggleRetailListings({
    getSource() {},
    getLayer() {},
    addSource(_, source) {
      markers = source.data.features
    },
    addLayer() {},
    on() {},
  })
  assert.equal(layer.failed.value, false)
  assert.deepEqual(layer.listings.value, [visible])
  assert.deepEqual(
    markers.map((marker) => marker.properties.id),
    [visible.id],
  )
})

test('editing a visible shop pin keeps hidden residential pins in the account store', (t) => {
  const scope = effectScope()
  const hidden = { ...pin, id: 'imot:92', signature: signature(flat) }
  let stored = JSON.stringify([pin, hidden])
  globalThis.window = new EventTarget()
  globalThis.localStorage = {
    getItem: () => stored,
    setItem: (_, value) => {
      stored = value
    },
  }
  userProfile.value = { id: 'a' }
  t.after(() => {
    scope.stop()
    userProfile.value = null
    delete globalThis.window
    delete globalThis.localStorage
  })
  const { sites, changeSite } = scope.run(useShopSites)
  assert.deepEqual(sites.value, [pin])
  assert.equal(visibleSeed(fromSavedPin(hidden)), false)
  changeSite(pin.id, { ...pin, evidence: 'visit' })
  assert.equal(sites.value[0].evidence, 'visit')
  assert.deepEqual(JSON.parse(stored)[1], hidden)
  changeSite(pin.id)
  assert.deepEqual(sites.value, [])
  assert.deepEqual(JSON.parse(stored), [hidden])
  changeSite(hidden.id)
  assert.deepEqual(JSON.parse(stored), [hidden])
})
