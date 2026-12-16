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
const { observed_at, offers, archive, clocks } = await read(api, '/api/local/rental-offers')
const origins = { address: 'https://address.bg', bgproperties: 'https://www.bulgarianproperties.com' }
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
    if (o.lifecycle === 'active') assert.equal(o.history[0].price_eur, o.price_eur)
    for (let i = 1; i < o.history.length; i++) {
      assert(Date.parse(o.history[i - 1].observed_at) >= Date.parse(o.history[i].observed_at))
    }
  }
  console.log('Archived rentals', archive.length)
  console.log('Commercial rentals', offers.length, 'unplaced', offers.filter(o => o.lat === null).length)
}
const { tiles } = await read(martin, '/catalog')
for (const source of ['sofiaplan_income_tiles', 'sofiaplan_zoning_tiles']) {
  assert(tiles?.[source], 'Missing Martin source ' + source)
  // Tile covering central Sofia at zoom 12.
  const tile = await fetch(`${martin}/${source}/12/2313/1509`)
  assert(
    tile.ok && (await tile.arrayBuffer()).byteLength,
    'Empty Sofia tile for ' + source,
  )
  console.log(source, 'OK')
}
