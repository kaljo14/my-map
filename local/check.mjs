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
