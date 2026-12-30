import { register } from 'node:module'
import assert from 'node:assert/strict'
import { test } from 'node:test'
register('./source-loader.mjs', import.meta.url)
const { changeBusiness, newPlan, samePlan, validPlan } =
  await import('../src/components/sites/plan.ts')
const { freshSite, validRow } = await import('../src/components/sites/site.ts')
const { economics, nextStep, questions, units } =
  await import('../src/components/sites/decision.ts')
const { exampleSites } = await import('../src/components/sites/exampleSites.ts')
const { matchedWindows } = await import('../src/components/sites/field.ts')
const { spatialRows } = await import('../src/components/sites/comparison.ts')
const { lang } = await import('../src/language.ts')
lang.value = 'en'

test('legacy records, independent search plans and JSONB key order', () => {
  const legacy = freshSite({ name: 'Old' })
  assert.ok(validRow(legacy))
  const plan = { ...newPlan('coffee'), time: '07:45', budget: '1900,50' }
  const row = freshSite({ name: 'Corner', plan })
  plan.time = '09:25'
  assert.equal(row.data.plan.time, '07:45')
  assert.ok(validRow(row))
  assert.ok(samePlan(plan, Object.fromEntries(Object.entries(plan).reverse())))
  assert.ok(!samePlan(plan, row.data.plan))
  for (const extra of [
    { branch: 'true' },
    { usableArea: '0' },
    { field: {} },
    { plan: null },
    { plan: { ...plan, time: '24:00' } },
  ])
    assert.ok(!validRow({ ...row, data: { ...row.data, ...extra } }))
})
test('input rules preserve unknowns, reject invalid values and allow switching units', () => {
  const p = newPlan()
  assert.ok(validPlan(p))
  for (const entry of [
    { profile: 'address' },
    { days: '00' },
    { days: '32' },
    { budget: '0' },
    { contribution: '0' },
    { overhead: '-1' },
    { lowExtras: '20', highExtras: '1' },
    { time: '23:61' },
    { capacity: '1.234' },
  ])
    assert.ok(!validPlan({ ...p, ...entry }))
  const monthly = changeBusiness(
    { ...p, days: '32', lift: '3', volume: '5', contribution: '1' },
    'gym',
  )
  assert.ok(validPlan(monthly))
  assert.equal(monthly.lift, '')
  assert.equal(monthly.contribution, '')
  assert.ok(validPlan(changeBusiness({ ...p, overhead: '-5' }, 'warehouse')))
})
test('sample comparison has matching observations, no shared state and a district-only lead', () => {
  const rows = exampleSites()
  assert.ok(rows.every(validRow))
  const [a, b, c] = rows
  const windows = matchedWindows(rows.map((r) => r.data))
  assert.equal(windows.length, 1)
  assert.deepEqual(
    windows[0].map((group) => group[0]?.passers),
    [31, 47, undefined],
  )
  assert.deepEqual(
    spatialRows([c, b, a]).map(({ index }) => index),
    [2, 3],
  )
  assert.deepEqual(spatialRows([c]), [])
  assert.deepEqual(spatialRows([...rows, ...rows]), [])
  a.data.plan.days = '1'
  assert.equal(b.data.plan.days, '26')
  assert.equal(exampleSites()[0].data.plan.days, '26')
})
test('premium, operating break-even, offer, spare capacity and contribution sensitivity', () => {
  const [a, b] = exampleSites().map((r) => r.data)
  const result = economics(b, a, a.plan)
  assert.deepEqual(result.premium, { low: 650, high: 650 })
  assert.equal(result.extra.low, 5)
  assert.equal(result.breakEven.low, 30)
  assert.equal(result.limit, 2100)
  assert.equal(result.excess.low, 200)
  assert.equal(result.offer.low, 1840)
  assert.equal(result.savings.low, 260)
  assert.equal(result.sensitivity[0].units.low, 6.25)
  assert.equal(result.overCapacity, true)
  assert.equal(nextStep(b, result).action, 'Negotiate')
  assert.equal(economics(a, a, a.plan).premium, undefined)
  assert.equal(economics(a, b, b.plan).extra.low, 0)
  const capped = economics(b, a, { ...a.plan, lift: '9' })
  assert.ok(capped.capped)
  assert.equal(capped.offer.high, 1970)
})
test('no premium for missing or inconsistent VAT, missing charges, costs or a purchase price', () => {
  const [a, b, c] = exampleSites().map((r) => r.data)
  const p = a.plan
  for (const vat of ['unknown', 'excluded']) {
    const estimate = economics({ ...b, costs: { ...b.costs, vat } }, a, p)
    assert.equal(estimate.premium, undefined)
    assert.equal(estimate.offer, undefined)
    assert.equal(estimate.excess, undefined)
    assert.equal(estimate.breakEven, undefined)
    if (vat === 'excluded') {
      assert.equal(nextStep(b, estimate).action, 'Call')
      assert.ok(
        questions(b, estimate.vatMismatch).some((line) =>
          line.includes('without VAT'),
        ),
      )
    }
  }
  assert.equal(economics(c, a, p).cost, undefined)
  assert.equal(economics(b, a, { ...p, days: '' }).extra, undefined)
  assert.equal(economics(b, a, { ...p, overhead: '' }).breakEven, undefined)
  assert.equal(economics(b, a, { ...p, contribution: '0' }).premium, undefined)
  const sale = freshSite({
    source: { kind: 'sale', asking: { price_eur: 120000 } },
  }).data
  assert.ok(questions(sale).some((q) => q.includes('purchase terms')))
  assert.equal(economics(sale, a, p).cost, undefined)
})
test('unknowns use explicit bounded charges, with the costliest reference at the lower end', () => {
  const [a, b] = exampleSites().map((r) => r.data)
  a.costs.extras = b.costs.extras = ''
  const p = { ...a.plan, lowExtras: '0', highExtras: '100' }
  assert.equal(economics(a, b, { ...p, lowExtras: '' }).cost, undefined)
  const result = economics(b, a, p)
  assert.deepEqual(result.premium, { low: 450, high: 650 })
  assert.deepEqual(result.offer, { low: 1790, high: 1890 })
  assert.deepEqual(result.savings, { low: 60, high: 260 })
  assert.equal(nextStep(b, result).action, 'Call')
  a.costs.extras = '0'
  assert.deepEqual(economics(a, b, p).cost, { low: 1400, high: 1400 })
})
test('other monthly costs are opt-in, required on both sites and counted once', () => {
  const [a, b] = exampleSites().map((r) => r.data)
  const p = { ...a.plan, includeEstimate: true }
  a.costs.estimate = '200'
  b.costs.upfront = '9999'
  assert.equal(economics(b, a, p).premium, undefined)
  b.costs.estimate = '300'
  const result = economics(b, a, p)
  assert.equal(result.limit, 1800)
  assert.equal(result.premium.low, 750)
  assert.equal(result.offer.low, 1740)
  assert.equal(economics(b, a, a.plan).premium.low, 650)
})
test('memberships use a month, bookings use trading days, office and warehouse skip sales', () => {
  const [a, b] = exampleSites().map((r) => r.data)
  const p = { ...a.plan, profile: 'gym', days: '', contribution: '25' }
  assert.equal(economics(b, a, p).extra.high, 26)
  assert.match(units('gym'), /members/)
  assert.match(units('salon'), /bookings/)
  assert.equal(
    economics(b, a, { ...p, profile: 'salon', days: '26' }).extra.high,
    1,
  )
  for (const profile of ['office', 'warehouse']) {
    const r = economics(b, a, { ...a.plan, profile })
    assert.equal(r.extra, undefined)
    assert.equal(r.excess.high, 200)
  }
})
test('site advice prioritizes hard failures, missing evidence and specific dated conflicts', () => {
  const [a, , lead] = exampleSites().map((r) => r.data)
  assert.equal(nextStep(a, {}).action, 'Visit')
  assert.equal(nextStep(a, {}, true).action, 'Check access')
  assert.equal(nextStep(lead, {}).action, 'Call')
  assert.ok(questions(lead).some((q) => q.includes('electrical')))
  assert.ok(questions(lead).every((q) => !q.includes('unloaded')))
  lead.checks.Utilities.status = 'fail'
  assert.equal(nextStep(lead, {}, true).action, 'Reject')
  assert.equal(nextStep(lead, {}).reason, 'Utilities')
  lang.value = 'bg'
  try {
    assert.equal(nextStep(lead, {}).action, 'Откажете')
    assert.match(questions(lead)[0], /вход/)
  } finally {
    lang.value = 'en'
  }
})
