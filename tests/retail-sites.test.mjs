import { register } from 'node:module'
import assert from 'node:assert/strict'
import { test } from 'node:test'
register('./source-loader.mjs', import.meta.url)
const {
  amount,
  fit,
  freshSite,
  fromListing,
  fromOffer,
  fromSavedPin,
  latestSource,
  linkSource,
  placed,
  recordCorrection,
  recurring,
  unlinkSource,
  validRow,
} = await import('../src/components/sites/site.ts')
const { fetchSites, saveSite, IdentityError, SiteError } = await import('../src/components/sites/siteStore.ts')
const http = (await import('../src/api/httpClient.ts')).default
const point = { lat: 42.69, lng: 23.32 }
const ad = {
  source: 'imot',
  offer_id: 91,
  neighborhood: 'Център',
  property_type: 'Магазин',
  url: '',
  lifecycle: 'active',
  scraped_at: '2026-03-16T12:00:00Z',
  price_eur: 1200,
  area_sqm: 90,
  vat: 'excluded',
  lat: null,
  lng: null,
}

test('a district-only lead has no location, and the original pin is separate from any building match', () => {
  const site = freshSite(fromOffer(ad, false, []))
  assert.ok(validRow(site))
  assert.equal(site.data.location.point, undefined)
  assert.equal(site.data.costs.rent, '1200')
  const s = freshSite(fromOffer({ ...ad, ...point, originalPin: { lat: 42.7, lng: 23.3 } }, false, []))
  assert.equal(s.data.location.point, undefined)
  assert.deepEqual(s.data.sources[0].original, { lat: 42.7, lng: 23.3 })
  const manual = freshSite(fromListing({ id: 'm1', title: 'Kiosk', ...point, address: 'Near park', price_eur: 970 }))
  assert.equal(manual.data.location.address, 'Near park')
  assert.deepEqual(manual.data.sources[0].original, point)
  assert.equal(manual.data.location.point, undefined)
  assert.equal(manual.data.costs.rent, '970')
})

test('verified locations require evidence, moving clears it and restoring leaves prior locations intact', () => {
  const row = freshSite({ point, name: 'Door' })
  row.data.location.evidence = 'visit'
  assert.equal(validRow(row), false)
  Object.assign(row.data.location, { reviewer: 'user', source: 'visit' })
  assert.equal(validRow(row), true)
  const prior = row.data.location
  const next = placed(prior, { lat: 42.7, lng: 23.31 })
  assert.equal(next.evidence, 'candidate')
  assert.equal(next.reviewer, '')
  row.data.location = next
  const updated = recordCorrection(row, prior)
  assert.deepEqual(updated.data.corrections[0].prior, prior)
  assert.equal(row.data.corrections.length, 0)
  updated.data.location = updated.data.corrections[0].prior
  const restored = recordCorrection(updated, next)
  assert.equal(restored.data.corrections.length, 2)
  assert.equal(restored.data.location.evidence, 'visit')
  assert.equal(recordCorrection(restored, { ...prior }).data.corrections.length, 2)
})

test('distinct ads, replay, withdrawal and unlink preserve the reviewed site and terms', async () => {
  const site = freshSite(fromOffer({ ...ad, ...point }, false, []))
  const d = site.data
  d.notes = 'private'
  d.nextAction = 'Meet broker'
  d.visits.push({ date: '2026-03-17', note: 'Inspect' })
  d.location.point = point
  const other = fromOffer({ ...ad, source: 'address', price_eur: 800 }, false, []).source
  linkSource(d, other)
  linkSource(d, other)
  assert.equal(d.sources.length, 2)
  assert.equal(d.history.length, 0)
  const current = await latestSource(d.sources[1], new AbortController().signal, async (sale, view, query) => {
    assert.equal(view, 'detail')
    assert.equal(sale, false)
    assert.equal(query.toString(), 'offer_source=imot&offer=91')
    return { offers: [{ ...ad, lifecycle: 'withdrawn', scraped_at: '2026-03-21T12:00:00Z', price_eur: 1000 }] }
  })
  linkSource(d, current)
  linkSource(d, fromSavedPin({ id: 'imot:91', ...point, savedAt: '2026-04-04T00:00:00Z' }).source)
  assert.equal(d.sources[0].status, 'withdrawn')
  assert.equal(d.history[0].asking.price_eur, 1200)
  assert.deepEqual(d.history[0].original, point)
  assert.equal(d.costs.rent, '1200')
  assert.equal(d.visits.length, 1)
  assert.equal(d.notes, 'private')
  assert.deepEqual(d.location.point, point)
  await assert.rejects(latestSource(other, new AbortController().signal, async () => ({ offers: [] })))
  assert.equal(d.sources.length, 2)
  unlinkSource(d, 0)
  assert.equal(d.history.length, 2)
  assert.equal(d.sources[0].kind, 'rent')
  assert.equal(d.nextAction, 'Meet broker')
  assert.equal(validRow(site), true)
})

test('cost basis is explicit and distinguishes unknown from zero and estimates', () => {
  for (const [o, sale] of [
    [ad, true],
    [{ ...ad, price_from: true }, false],
    [{ ...ad, price_usd: 500 }, false],
  ]) {
    assert.equal(freshSite(fromOffer(o, sale, [])).data.costs.rent, '')
  }
  const { costs } = freshSite(fromOffer(ad, false, [])).data
  costs.estimate = '500'
  costs.upfront = '8000'
  assert.equal(recurring(costs), null)
  costs.extras = '0'
  assert.equal(recurring(costs), 1200)
  costs.extras = '20,02'
  assert.equal(recurring(costs), 1220.02)
  assert.equal(costs.vat, 'excluded')
  for (const s of ['-2', '1e3', '1.999', '', '€100']) assert.equal(amount(s), null)
})

test('only required fit checks block a site, and pending is separate from passed', () => {
  const { checks } = freshSite().data
  checks.Access.status = 'fail'
  assert.equal(fit(checks), 'unset')
  checks.Utilities.required = true
  assert.equal(fit(checks), 'pending')
  checks.Utilities.status = 'pass'
  assert.equal(fit(checks), 'passed')
  checks.Access.required = true
  assert.equal(fit(checks), 'blocked')
})

test('private reads isolate damaged documents and refuse responses for a different account', async (t) => {
  const row = { ...freshSite({ name: 'One' }), revision: 1 }
  const get = t.mock.method(http, 'get', async () =>
    Response.json({ account: 'a', result: [row, null, {}, { id: 'old', data: { schema: 2 } }] }),
  )
  const data = await fetchSites('a')
  assert.equal(data.unreadable, 3)
  assert.equal(data.rows[0].data.name, 'One')
  await assert.rejects(fetchSites('b'), IdentityError)
  await assert.rejects(fetchSites(''), IdentityError)
  assert.equal(get.mock.calls.length, 2)
  get.mock.mockImplementation(async () => new Response(null, { status: 401 }))
  await assert.rejects(fetchSites('a'), IdentityError)
})

test('saves include only document, account, ID and revision, with no silent retry of conflicts', async (t) => {
  const row = freshSite({ name: 'Kiosk' })
  const post = t.mock.method(http, 'post', async (path, body) => {
    assert.equal(path, '/api/retail-sites')
    assert.deepEqual(body, { data: row.data, id: row.id, revision: 0, account: 'a' })
    return Response.json({ account: 'a', result: { ...row, revision: 1 } })
  })
  const created = await saveSite('a', row)
  assert.equal(created.revision, 1)
  post.mock.mockImplementation(async () => new Response(null, { status: 409 }))
  await assert.rejects(saveSite('a', created), SiteError)
  assert.equal(post.mock.calls.length, 2)
  post.mock.mockImplementation(async () => new Response(null, { status: 403 }))
  await assert.rejects(saveSite('a', created), IdentityError)
  created.data.notes = 'ю'.repeat(34000)
  await assert.rejects(saveSite('a', created), SiteError)
  assert.equal(post.mock.calls.length, 3)
})

test('site decisions survive later edits, rejection and archive without duplicate entries', async () => {
  const { revision, clone } = await import('../src/components/sites/site.ts')
  const lead = revision(freshSite({ name: 'Corner' }))
  const edit = clone(lead)
  edit.data.stage = 'rejected'
  edit.data.decision = 'Entrance too narrow'
  const rejected = revision(edit, lead)
  assert.equal(lead.data.decisions.length, 1)
  assert.equal(rejected.data.decisions.length, 2)
  assert.equal(revision(rejected, rejected).data.decisions.length, 2)
  const last = clone(rejected)
  last.data.stage = 'archived'
  last.data.decision = ''
  const archived = revision(last, rejected)
  assert.equal(archived.data.decisions[1].reason, 'Entrance too narrow')
  assert.equal(validRow(archived), true)
})

test('manual records use their own endpoint and a failed lookup never removes a saved listing', async (t) => {
  const retail = (await import('../src/api/retailListings.ts')).default
  const listing = { id: crypto.randomUUID(), title: 'Corner', ...point, price_eur: 600, updated_at: '2026-03-16T08:00:00Z' }
  const { data } = freshSite(fromListing(listing))
  const get = t.mock.method(retail, 'getListing', async (id) => {
    assert.equal(id, listing.id)
    return { ...listing, price_eur: 570, updated_at: '2026-03-18T08:00:00Z' }
  })
  const signal = new AbortController().signal
  linkSource(data, await latestSource(data.sources[0], signal))
  assert.equal(data.sources[0].asking.price_eur, 570)
  assert.equal(data.history[0].asking.price_eur, 600)
  assert.equal(data.costs.rent, '600')
  get.mock.mockImplementation(async () => { throw Error('Unavailable') })
  await assert.rejects(latestSource(data.sources[0], signal))
  assert.equal(data.sources[0].asking.price_eur, 570)
  assert.equal(data.history.length, 1)
})
