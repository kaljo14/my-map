import assert from 'node:assert/strict'
import { register } from 'node:module'
import { test } from 'node:test'
register('./source-loader.mjs', import.meta.url)

const { coffeeExample, economics, recurring } =
  await import('../src/components/sites/economics.ts')

test('the public coffee example and the saved-site demo share costs and calculations without sharing edits', async () => {
  const { reference, candidate, plan } = coffeeExample()
  assert.deepEqual(Object.keys(reference), ['costs'])
  assert.deepEqual(Object.keys(candidate), ['costs'])
  assert.equal(recurring(reference.costs), 1450)
  assert.equal(recurring(candidate.costs), 2100)
  const { exampleSites } =
    await import('../src/components/sites/exampleSites.ts')
  const [a, b] = exampleSites().map((row) => row.data)
  assert.deepEqual(reference.costs, a.costs)
  assert.deepEqual(candidate.costs, b.costs)
  assert.deepEqual(plan, a.plan)
  const result = economics(candidate, reference, plan)
  assert.deepEqual(result, economics(b, a, a.plan))
  assert.equal(result.extra.low, 5)
  assert.equal(result.savings.low, 260)
  candidate.costs.rent = '1690'
  plan.lift = '4'
  assert.equal(economics(candidate, reference, plan).savings.low, -130)
  assert.equal(coffeeExample().candidate.costs.rent, '1950')
  assert.equal(coffeeExample().plan.lift, '3')
})
