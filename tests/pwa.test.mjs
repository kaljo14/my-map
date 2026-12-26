import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const read = path => readFileSync(new URL('../' + path, import.meta.url))

test('Home Screen launches the overview with square icons at their advertised sizes', () => {
  const html = read('index.html').toString()
  assert.ok(html.includes('rel="manifest" href="/manifest.webmanifest"'))
  assert.ok(html.includes('rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"'))
  const manifest = JSON.parse(read('public/manifest.webmanifest'))
  assert.equal(manifest.display, 'standalone')
  assert.equal(manifest.scope, '/')
  assert.equal(manifest.start_url, '/monitor')

  const icons = [{ src: '/apple-touch-icon.png', sizes: '180x180' }, ...manifest.icons]
  for (const size of [180, 192, 512]) {
    const icon = icons.find(icon => icon.sizes === `${size}x${size}`)
    assert.ok(icon, `Missing ${size}px icon`)
    const png = read('public' + icon.src)
    assert.equal(png.toString('ascii', 1, 4), 'PNG')
    assert.equal(png.readUInt32BE(16), size)
    assert.equal(png.readUInt32BE(20), size)
  }
})

function worker(fetch) {
  const origin = 'https://lonctus.test'
  const handlers = {}
  const self = {
    location: { origin },
    addEventListener(type, handler) { handlers[type] = handler },
  }
  runInNewContext(read('public/sw.js').toString(), { self, URL, Response, fetch })
  return (path, options) => {
    let response
    handlers.fetch({
      request: { url: new URL(path, origin).href, mode: 'navigate', method: 'GET', ...options },
      respondWith(result) { response = result },
    })
    return response
  }
}

test('the worker leaves APIs, resources, other origins and form posts alone', () => {
  const handle = worker(assert.fail)
  assert.equal(handle('/api/martin/layer/8/1/2'), undefined)
  assert.equal(handle('/api/sale-offers', { mode: 'cors' }), undefined)
  assert.equal(handle('/monitor', { mode: 'same-origin' }), undefined)
  assert.equal(handle('/sign-in', { method: 'POST' }), undefined)
  assert.equal(handle('https://clerk.example/sign-in'), undefined)
})

test('only failed page loads get a retry screen, preserving server responses and deep links', async () => {
  const denied = new Response('', { status: 401 })
  const online = worker(async request => {
    assert.equal(request.url, 'https://lonctus.test/monitor/activity?market=sale')
    return denied
  })
  assert.equal(await online('/monitor/activity?market=sale'), denied)

  const offline = worker(async () => { throw new TypeError('Network unavailable') })
  for (const path of ['/', '/monitor', '/monitor/activity?market=sale', '/map', '/retail/shops', '/features', '/sign-in']) {
    const response = await offline(path)
    assert.equal(response.status, 503)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.match(response.headers.get('Content-Type'), /^text\/html/)
    assert.match(await response.text(), /location\.reload\(\)/)
  }
})
