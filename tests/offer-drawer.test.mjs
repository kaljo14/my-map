import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { createServer } from 'vite'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'

async function drawerServer(t) {
  const vite = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)),
    configFile: false, plugins: [vue()],
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  return vite
}

test('a regional house opens its sale price history, portal and gallery without city lookups', async t => {
  const vite = await drawerServer(t)
  const { default: Drawer } = await vite.ssrLoadModule('/src/components/monitor/OfferDrawer.vue')
  const { default: http } = await vite.ssrLoadModule('/src/api/httpClient.ts')
  const { sofiaDate } = await vite.ssrLoadModule('/src/api/adresLocations.ts')
  const { lang } = await vite.ssrLoadModule('/src/language.ts')
  lang.value = 'bg'
  const get = t.mock.method(http, 'get', async () => Response.json([]))
  const at = '2026-12-21T07:05:00Z'
  const offer = {
    source: 'imot', offer_id: 34, property_type: 'House', lifecycle: 'active', lat: 42.69, lng: 23.36,
    area_sqm: 101, price_eur: 89000, first_seen: '2026-11-21T07:05:00Z', scraped_at: at,
    url: 'https://www.imot.bg/obiava-1r179743250986764-prodava-kashta-oblast-sofiya-gr-kostinbrod',
    asking: { first_eur: 100000, last_eur: 89000, cuts: 1, rises: 0,
      first_at: '2026-12-01T12:00:00Z', first_cut_at: at, last_at: at },
  }
  const event = { id: '1', kind: 'price_changed', at, source: offer.source, offer_id: offer.offer_id,
    before: { area_sqm: 101, price_eur: 100000 }, after: { area_sqm: 101, price_eur: 89000 } }
  const html = await renderToString(createSSRApp(Drawer, {
    offer, market: { clocks: { imot: at }, scan_status: {} }, now: Date.parse('2026-12-21T11:00:00Z'),
    events: [event], selectedEvent: event, sale: true, oblast: true, starred: false,
    followUpFailed: false, similar: [], sites: [], siteSaveFailed: false,
  }))
  for (const text of ['Софийска област', 'Намаление', 'Дни до първото намаление', offer.url]) {
    assert.ok(html.includes(text), text)
  }
  assert.match(html, /−11(?:[.,]0)?%/)
  assert.match(html, /На пазара · 30 дни по наши данни/)
  assert.ok(html.includes('Първо засичане · ' + sofiaDate(offer.first_seen)))
  assert.ok(html.includes('Последно засечена · ' + sofiaDate(at)))
  // The regional Imot.bg collection is current even when the city would be overdue.
  assert.match(html, /Покажи на картата/)
  assert.doesNotMatch(html, /Данните от портала са остарели|\/мес/)
  assert.equal(get.mock.callCount(), 1)
  const gallery = new URL(get.mock.calls[0].arguments[0], 'http://localhost')
  assert.equal(gallery.pathname, '/api/sale-offers')
  assert.deepEqual(Object.fromEntries(gallery.searchParams),
    { view: 'photos', offer_source: 'imot', offer: '34', region: 'oblast' })
  const withoutPin = neighborhood => renderToString(createSSRApp(Drawer, {
    offer: { ...offer, lat: null, lng: null, neighborhood },
    market: { clocks: { imot: at }, scan_status: {} }, now: Date.parse(at), events: [],
    sale: true, oblast: true, starred: false, followUpFailed: false, similar: [], sites: [], siteSaveFailed: false,
  }))
  const approximate = await withoutPin('Костинброд')
  assert.match(approximate, /Само населено място/)
  assert.match(approximate, /Покажи на картата/)
  assert.doesNotMatch(await withoutPin(null), /Покажи на картата/)
})

test('the business drawer renders only verified commercial cards, matches and activity', async t => {
  const vite = await drawerServer(t)
  globalThis.window = { location: { pathname: '/business/listings', search: '' } }
  try {
    const { businessSelector } = await vite.ssrLoadModule('/src/businessSelector.ts')
    assert.equal(businessSelector, true)
  } finally {
    delete globalThis.window
  }
  const { default: Drawer } = await vite.ssrLoadModule('/src/components/monitor/OfferDrawer.vue')
  const { default: http } = await vite.ssrLoadModule('/src/api/httpClient.ts')
  const get = t.mock.method(http, 'get', async () => Response.json([]))
  const at = '2026-12-21T07:05:00Z'
  const office = {
    source: 'address', offer_id: 1, property_type: 'Офис', lifecycle: 'active',
    lat: null, lng: null, price_eur: 600, scraped_at: at, url: 'https://address.bg/offer1',
    reposts: ['https://address.bg/offer2'],
    other_listings: [{ source: 'address', offer_id: 3, url: 'https://address.bg/offer3' }],
  }
  const apartment = { ...office, property_type: 'Studio', offer_id: 4, price_eur: 744 }
  const event = { ...office, id: 'e', at, kind: 'terms_changed',
    before: { property_type: 'House' }, after: { property_type: 'Офис' } }
  const pair = { ...office, area_sqm: 50, vat: 'excluded', neighborhood: 'Център', other_listings: [] }
  const counterpart = { ...pair, source: 'imot', url: 'https://example.test/office', offer_id: 6 }
  const render = offer => renderToString(createSSRApp(Drawer, {
    offer, market: { clocks: { address: at }, scan_status: {} }, now: Date.parse(at),
    events: [event], sale: true, starred: false, followUpFailed: false,
    similar: [apartment, { ...office, offer_id: 5, price_eur: 855 }, counterpart],
    sites: [], siteSaveFailed: false,
  }))
  assert.doesNotMatch(await render(apartment), /article|744|Studio/)
  assert.equal(get.mock.callCount(), 0)
  const html = await render(office)
  assert.ok(html.includes(office.url))
  assert.doesNotMatch(html, /offer2|offer3|855|744|House|Studio/)
  assert.match(await render(pair), /Imot.bg/)
  const conflict = await render({ ...pair, commercial_evidence: { floor: { status: 'conflict' } } })
  assert.doesNotMatch(conflict, /855|Imot.bg/)

  const peer = { ...counterpart, property_type: 'Shop', floor: 0, reposts: null, missing_count: 0 }
  const shop = { ...pair, property_type: 'Магазин', possible_duplicates: [{ ...peer, evidence: 'same_terms' }] }
  const renderShop = (changes = {}) => {
    const app = createSSRApp(Drawer, {
      offer: shop, market: { clocks: { address: at }, scan_status: {}, offers: [{ ...peer, ...changes }] },
      now: Date.parse(at), events: [], sale: false, starred: false, followUpFailed: false,
      similar: [], sites: [], siteSaveFailed: false,
    })
    app.config.globalProperties.$t = name => name
    app.component('RouterLink', { render: () => null })
    return renderToString(app)
  }
  assert.match(await renderShop(), /Imot.bg/)
  for (const changes of [{ url: 'https://other.invalid' }, { price_eur: 610 }, { floor: 2 }, { floor: null },
    { vat: 'included' }, { missing_count: 1 }, { lifecycle: 'withdrawn' }, { scraped_at: '2026-12-20' },
    { area_sqm: 100 }, { neighborhood: 'Лозенец' }, { commercial_evidence: { vat: { status: 'conflict' } } }]) {
    assert.doesNotMatch(await renderShop(changes), /Imot.bg/)
  }
})
