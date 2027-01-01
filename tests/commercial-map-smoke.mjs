// Optional Chrome test from the frontend root. The guest application loads
// a local synthetic inventory and empty tiles. A promise controls the order
// of the viewport and map style so the test needs no fixed delay.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'

const { chromium } = createRequire(resolve(process.argv[2] ?? '.', 'package.json'))('playwright')
const cacheDir = await mkdtemp(join(tmpdir(), 'commercial-map-'))
const offer = {
  source: 'address', offer_id: 1, property_type: 'Shop', lifecycle: 'active',
  lat: 42.6977, lng: 23.3219, price_eur: 1200, area_sqm: 48,
}

async function run(browser, root, phase) {
  const slowTiles = phase === 'tiles'
  const slowGlyphs = phase === 'glyphs'
  const offers = slowGlyphs ? [offer, { ...offer, offer_id: 2 }] : [offer]
  const page = await browser.newPage({ viewport: { width: 1280, height: 940 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(15000)
  const pending = Promise.withResolvers()
  const firstTile = Promise.withResolvers()
  const firstListings = Promise.withResolvers()
  const firstGlyph = Promise.withResolvers()
  let tiles = 0, responses = 0
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  await page.route('**/*', async route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.hostname === 'tiles.openfreemap.org')
      return route.fulfill({ json: {
        version: 8, sources: {}, glyphs: root + '/glyphs/{fontstack}/{range}.pbf',
        layers: [{ id: 'plain', type: 'background', paint: { 'background-color': '#eeffff' } }],
      } })
    if (url.origin !== root) return route.abort()
    if (url.pathname.startsWith('/glyphs/')) {
      firstGlyph.resolve()
      if (slowGlyphs) await pending.promise
      return route.fulfill({ status: 200, body: '' })
    }
    if (!url.pathname.startsWith('/api/')) return route.continue()
    if (url.pathname.includes('sofiaplan_neighborhoods_tiles')) {
      tiles++
      firstTile.resolve()
      if (slowTiles) await pending.promise
      return route.fulfill({ status: 204 })
    }
    if (url.pathname.endsWith('-offers')) {
      const q = { ...Object.fromEntries(url.searchParams), ...req.postDataJSON() }
      if (q.view === 'viewport') {
        responses++
        firstListings.resolve()
        if (phase === 'response') await pending.promise
      }
      return route.fulfill({
        json: { version: 'test', active: offers.length, unplaced: 0, offers, types: ['Shop'], areas: [] },
        headers: { 'X-Market-View': q.view },
      })
    }
    return route.fulfill({ json: [] })
  })
  try {
    await page.goto(root + '/business?lat=42.6977&lng=23.3219&zoom=15&panel=listings')
    // The panel itself waits for the response that the fast-style
    // scenario is holding back. Wait for the map controls instead.
    await page.locator('.maplibregl-ctrl-zoom-in').waitFor()
    await page.evaluate(async () => {
      const { useLayerStore } = await import('/src/stores/layerStore.ts')
      const store = useLayerStore()
      window.guest = () => {
        const map = store.mapInstance, layer = 'adres-locations-circle'
        return {
          ready: !!map?.isStyleLoaded(), loaded: store.adresLocations.listings.length,
          rendered: map?.getLayer(layer) ? map.queryRenderedFeatures({ layers: [layer] }).length : 0,
        }
      }
    })
    // The first HTTP request can also precede the very first tile request.
    // Observe both interceptions before asserting which response won.
    let timer
    try {
      await Promise.race([
        Promise.all([firstTile.promise, firstListings.promise, slowGlyphs ? firstGlyph.promise : null]),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error('Missing tile, listing or requested glyph')), 15000)
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
    if (slowGlyphs) {
      await page.waitForFunction(() => window.guest().loaded === 2 && window.guest().rendered === 1)
      const count = await page.evaluate(async () => {
        const { useLayerStore } = await import('/src/stores/layerStore.ts')
        return useLayerStore().mapInstance.queryRenderedFeatures({ layers: ['adres-locations-circle'] })[0].properties.count
      })
      assert.equal(count, 2)
      console.log('Glyphs still pending', await page.evaluate(() => window.guest()))
    } else await page.waitForFunction(slow => slow ? window.guest().loaded === 1 : window.guest().ready, slowTiles)
    const first = await page.evaluate(() => window.guest())
    if (slowTiles) {
      assert.equal(first.ready, false)
      assert.ok(tiles > 0)
      // The withheld district tiles are unrelated to the valid commercial
      // layer. Require its point before letting even the first tile arrive.
      await page.waitForFunction(() => window.guest().rendered === 1)
      const during = await page.evaluate(() => window.guest())
      assert.deepEqual(during, { ready: false, loaded: 1, rendered: 1 })
      console.log('Tiles still pending', during)
    } else if (!slowGlyphs) assert.equal(first.loaded, 0)
    pending.resolve()
    await page.waitForFunction(() => window.guest().ready && window.guest().rendered === 1)
    assert.equal(responses, 1)
    assert.deepEqual(errors, [])
    console.log('Delayed', phase, await page.evaluate(() => window.guest()))
  } finally {
    pending.resolve()
    await page.close()
  }
}

let server, browser
try {
  server = await createServer({ configFile: 'local/vite.config.js', cacheDir,
    optimizeDeps: { include: ['@clerk/localizations'] },
    server: { host: '127.0.0.1', port: 19247, strictPort: false, hmr: false } })
  await server.listen()
  const root = server.resolvedUrls.local[0].replace(/\/$/, '')
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] })
  for (const phase of ['glyphs', 'tiles', 'response']) await run(browser, root, phase)
} finally {
  await browser?.close()
  await server?.close()
  await rm(cacheDir, { recursive: true, force: true })
}
