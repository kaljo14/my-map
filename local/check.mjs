import assert from 'node:assert/strict'

const origin = process.env.MAP_ORIGIN
const api = origin || 'http://127.0.0.1:18080'
const martin = origin ? origin + '/api/martin' : 'http://127.0.0.1:13000'

async function read(base, path) {
  const response = await fetch(base + path, {
    signal: AbortSignal.timeout(15000),
  })
  assert(response.ok, `${path} returned ${response.status}`)
  return response.json()
}

if (origin) {
  const page = await fetch(origin + '/map')
  assert(page.ok && (await page.text()).includes('/local/stack.js'), 'Missing local map entry')
} else {
  await read(api, '/readyz')
}
for (const path of [
  'adres-locations',
  'bgproperties-locations',
  'retail-listings',
  'places',
]) {
  const items = await read(api, '/api/' + path)
  assert(Array.isArray(items) && items.length, 'No rows for ' + path)
  console.log(path, items.length)
}
for (const market of ['rental', 'sale']) {
  const { observed_at, offers, archive, clocks, events } = await read(api, '/api/local/' + market + '-offers?activity=1')
  assert(Array.isArray(events))
  assert.equal(new Set(events.map(e => e.id)).size, events.length)
  const ids = new Set([...offers, ...archive].map(o => o.source + ':' + o.offer_id))
  for (const [i, e] of events.entries()) {
    assert(ids.has(e.source + ':' + e.offer_id))
    assert(Number.isFinite(Date.parse(e.at)))
    if (i) assert(Date.parse(e.at) <= Date.parse(events[i - 1].at))
    if (e.kind === 'withdrawn') assert(e.before && !e.after)
  }
  const origins = { imot: 'https://www.imot.bg', imoti: 'https://imoti.bg', home2u: 'https://home2u.bg', address: 'https://address.bg', bgproperties: 'https://www.bulgarianproperties.com' }
  for (const source of Object.keys(origins)) {
    assert(Object.hasOwn(clocks, source))
    if (clocks[source]) assert(offers.some(o => o.source === source))
  }
  assert(Array.isArray(offers))
  if (observed_at) {
    assert(offers.length && Number.isFinite(Date.parse(observed_at)))
    assert.equal(new Set(offers.map(o => o.source + ':' + o.offer_id)).size, offers.length)
    for (const o of offers) {
      assert((o.lat === null && o.lng === null) || (Number.isFinite(o.lat) && Number.isFinite(o.lng)))
      assert.equal(new URL(o.url).origin, origins[o.source])
      if (o.price_from || o.area_max_sqm) assert.equal(o.price_per_sqm, null)
    }
    assert(Array.isArray(archive))
    const all = [...offers, ...archive]
    assert.equal(new Set(all.map(o => o.source + ':' + o.offer_id)).size, all.length)
    for (const o of all) {
      assert(Array.isArray(o.history))
      if (o.lifecycle === 'historical') assert.equal(o.first_seen, null)
      else assert(Date.parse(o.first_seen) <= Date.parse(o.scraped_at), 'Invalid listing observation span')
      if (o.lifecycle === 'active') assert.equal(o.history[0].price_eur, o.price_eur)
      for (let i = 1; i < o.history.length; i++) {
        assert(Date.parse(o.history[i - 1].observed_at) >= Date.parse(o.history[i].observed_at))
      }
    }
    console.log('Archived ' + market + ' listings', archive.length)
    console.log(market + ' listings', offers.length, 'unplaced', offers.filter(o => o.lat === null).length)
  }
}
const { tiles } = await read(martin, '/catalog')
for (const retired of ['sofiaplan_census_addresses_tiles','sofiaplan_property_prices_tiles']) {
  assert(!tiles?.[retired], 'Retired Martin source ' + retired)
  const direct = await fetch(martin + '/' + retired + '/12/2313/1509')
  assert.equal(direct.status, 404, 'Retired tiles must be unreachable')
}
for (const source of ['sofiaplan_neighborhoods_tiles','sofia_census_2021','sofia_pois_20261219']) {
  assert(tiles?.[source], 'Missing Martin source ' + source)
  // Tile covering central Sofia at zoom 12.
  const tile = await fetch(`${martin}/${source}/12/2313/1509`)
  assert(
    tile.ok && (await tile.arrayBuffer()).byteLength,
    'Empty Sofia tile for ' + source,
  )
  console.log(source, 'OK')
}
