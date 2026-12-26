import assert from 'node:assert/strict'
import { register } from 'node:module'
import { test } from 'node:test'
import { deferMarketRequests } from './market-requests.mjs'
import { setImmediate as flush } from 'node:timers/promises'
import { effectScope, nextTick, ref, shallowRef } from 'vue'

register('./source-loader.mjs', import.meta.url)
const { default: http } = await import('../src/api/httpClient.ts')
const { useOfferSelection } =
  await import('../src/components/monitor/useOfferSelection.ts')

function setup(t, marketName, routeOffer) {
  const scope = effectScope()
  t.after(() => scope.stop())
  const data = shallowRef()
  const byKey = shallowRef(new Map())
  const shopFinder = ref(false)
  const market = ref(marketName)
  const calls = deferMarketRequests(t, http)
  const selection = scope.run(() =>
    useOfferSelection({
      data,
      market,
      byKey,
      shopFinder,
      routeOffer: () => routeOffer,
    }),
  )
  return { ...selection, data, byKey, shopFinder, calls }
}

test('direct house links wait for the first page and preserve the selected price change', async (t) => {
  const s = setup(t, 'houses', 'imot:7')
  s.selected.value = 'imot:7'
  s.eventId.value = 'e'
  await nextTick()
  assert.equal(s.calls.length, 0)
  s.data.value = { events: [] }
  await nextTick()
  assert.equal(s.calls[0].path, '/api/sale-offers')
  assert.deepEqual(s.calls[0].query, {
    view: 'detail',
    type: 'Houses',
    region: 'oblast',
    offer_source: 'imot',
    offer: '7',
  })
  const house = { source: 'imot', offer_id: 7, property_type: 'House' }
  const event = { ...house, id: 'e', kind: 'price_changed' }
  s.calls[0].respond({ offers: [house], events: [event] })
  await flush()
  assert.deepEqual(s.current.value, house)
  assert.deepEqual(s.selectedEvent.value, event)
  s.data.value = { version: 'updated', events: [] }
  await nextTick()
  s.calls[1].respond({ offers: [{ ...house, property_type: 'Shop' }] })
  await flush()
  assert.equal(s.current.value, undefined)
})

test('changing offers cancels stale details and retains the correct fallback after a failure', async (t) => {
  const s = setup(t, 'rent')
  const shop = { source: 'imot', offer_id: 7, property_type: 'Shop' }
  const event = { ...shop, id: 'e', kind: 'price_changed' }
  const office = { source: 'address', offer_id: 7, property_type: 'Office' }
  const other = { ...office, id: 'other', kind: 'new' }
  s.data.value = { version: 'v', events: [other] }
  s.byKey.value.set('address:7', office)
  s.openBriefListing(shop, event)
  await nextTick()
  assert.deepEqual(s.current.value, shop)
  assert.deepEqual(s.selectedEvent.value, event)
  s.openEvent(other)
  await nextTick()
  assert.ok(s.calls[0].signal.aborted)
  s.calls[0].respond({ offers: [shop] })
  await flush()
  assert.ok(s.detailsLoading.value)
  s.calls[1].respond({}, 503)
  await flush()
  assert.equal(s.detailsLoading.value, false)
  assert.deepEqual(s.current.value, office)
  assert.equal(s.selectedEvent.value, undefined)
  assert.deepEqual(s.selectedEvents.value, [other])
  s.shopFinder.value = true
  assert.equal(s.current.value, undefined)
  s.resetSelection()
  assert.equal(s.selected.value, '')
})
