import { register } from 'node:module'
import assert from 'node:assert/strict'
import { test } from 'node:test'
register('./source-loader.mjs', import.meta.url)
const { isBusinessPath, businessPath, legacyBusinessPath } = await import('../src/businessSelector.ts')
const { readBusinessMarket, scopeBusinessQuery } = await import('../src/api/businessMarket.ts')
const { commercialSearches, commercialTypesParam } = await import('../src/composables/commercialListings.ts')
const { businessRoutes } = await import('../src/router/business.ts')

test('Business is its own authenticated workspace, with no inherited tab setting', () => {
  for (const route of businessRoutes) {
    assert.equal(isBusinessPath(route.path), true)
    assert.equal(route.meta.requiresAuth, true)
  }
  assert.equal(isBusinessPath('/retail/shops'), true)
  for (const path of ['/map', '/', '/monitor', '/monitor/watchlist', '/monitor/houses', '/business-old']) {
    assert.equal(isBusinessPath(path), false)
  }
  assert.equal(legacyBusinessPath('/map', '1'), '/business')
  assert.equal(legacyBusinessPath('/monitor/watchlist', '1'), '/business/sites')
  assert.equal(legacyBusinessPath('/monitor', '0'), undefined)
  assert.equal(legacyBusinessPath('/monitor', ['1', '0']), undefined)
  assert.equal(businessPath('inventory'), '/business/listings')
  assert.equal(businessPath('activity'), '/business/activity')
})

test('Commercial links discard regional houses and apartment types while preserving price and district', () => {
  for (const type of ['Houses', 'Къща', '2-bedroom apartment', 'Studio', '']) {
    const state = readBusinessMarket({ market: 'sale', region: 'oblast', houses: 'all', type, district: 'Център', max: '900' }, Date.now(), 'inventory')
    assert.equal(state.market, 'sale')
    assert.equal(state.houseArea, '')
    assert.equal(state.filters.type, '')
    assert.equal(state.filters.district, 'Център')
    assert.equal(state.filters.max, '900')
    const params = scopeBusinessQuery(new URLSearchParams({ region: 'oblast', settlement: 'all', type }))
    assert.equal(params.has('type'), false)
    assert.equal(params.has('region'), false)
    assert.equal(params.has('settlement'), false)
    assert.equal(params.get('searches'), commercialSearches)
  }
  const shop = readBusinessMarket({ type: 'Магазин' }, Date.now(), 'inventory')
  assert.equal(shop.market, 'rent')
  assert.equal(shop.filters.type, 'Shop')
  const scoped = scopeBusinessQuery(new URLSearchParams({ allowed_types: commercialTypesParam, searches: '[{}]' }))
  assert.equal(scoped.get('searches'), '[{}]')
  assert.equal(JSON.parse(scoped.get('allowed_types')).length, 28)
})
