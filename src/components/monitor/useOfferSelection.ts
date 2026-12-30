import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { category, type AddressOffer } from '@/api/adresLocations'
import { businessSelector } from '@/businessSelector'
import {
  isCommercialEvent,
  isCommercialOffer,
} from '@/composables/commercialListings'
import {
  fetchMarketPageWithTimeout,
  key,
  type Event,
  type MarketPage,
} from '@/api/monitor'
import { monitorParams, type PropertyMarket } from '@/api/monitorLink'

interface SelectionOptions {
  market: Ref<PropertyMarket>
  data: Ref<MarketPage | undefined>
  byKey: Ref<Map<string, AddressOffer>>
  shopFinder: Ref<boolean>
  routeOffer: () => unknown
}

export function useOfferSelection({
  market,
  data,
  byKey,
  shopFinder,
  routeOffer,
}: SelectionOptions) {
  const selected = ref('')
  const eventId = ref('')
  const details = shallowRef<MarketPage>()
  const detailsLoading = ref(false)
  const brief = shallowRef<{ offer: AddressOffer; event?: Event }>()

  function allowed(offer: AddressOffer) {
    if (
      businessSelector &&
      (market.value === 'houses' || !isCommercialOffer(offer))
    )
      return false
    if (shopFinder.value && category(offer) !== 'Shop') return false
    if (market.value === 'houses' && category(offer) !== 'Houses') return false
    return true
  }
  const current = computed(() => {
    const offer =
      details.value?.offers[0] ??
      byKey.value.get(selected.value) ??
      brief.value?.offer
    if (!offer || !allowed(offer) || key(offer) !== selected.value) return
    return offer
  })
  const selectedEvents = computed(() => {
    if (businessSelector && !current.value) return []
    const events = details.value?.events ?? data.value?.events ?? []
    return events.filter(
      (event) =>
        key(event) === selected.value &&
        (!businessSelector || isCommercialEvent(event)),
    )
  })
  const selectedEvent = computed(() => {
    if (businessSelector && !current.value) return
    const matches = (event: Event) =>
      event.id === eventId.value &&
      key(event) === selected.value &&
      (!businessSelector || isCommercialEvent(event)) &&
      event.kind === 'price_changed'
    const event = brief.value?.event
    return (
      details.value?.events.find(matches) ??
      data.value?.events.find(matches) ??
      (event && matches(event) ? event : undefined)
    )
  })

  function openBriefListing(offer: AddressOffer, event?: Event) {
    if (businessSelector && !allowed(offer)) return
    brief.value = { offer, event }
    selected.value = key(offer)
    eventId.value = event?.kind === 'price_changed' ? event.id : ''
  }

  function openEvent(event: Event) {
    if (businessSelector && !isCommercialEvent(event)) return
    selected.value = key(event)
    eventId.value = event.kind === 'price_changed' ? event.id : ''
  }

  function resetSelection() {
    brief.value = undefined
    details.value = undefined
    selected.value = ''
    eventId.value = ''
  }

  // A direct link may select an offer before the first page arrives. Older
  // responses without a publication version still need an initial detail read.
  const version = computed(() => data.value && (data.value.version ?? ''))
  watch([selected, market, version], async ([id, scope], _, cleanup) => {
    if (brief.value && key(brief.value.offer) !== id) brief.value = undefined
    if (id !== routeOffer() && !selectedEvent.value) eventId.value = ''
    details.value = undefined
    detailsLoading.value = false
    if (!id || !data.value) return
    if (businessSelector && scope === 'houses') return resetSelection()
    const [source, offerID] = id.split(':')
    if (!source || !offerID) return

    const controller = new AbortController()
    cleanup(() => controller.abort())
    detailsLoading.value = true
    try {
      const params = monitorParams(scope)
      params.set('offer_source', source)
      params.set('offer', offerID)
      const result = await fetchMarketPageWithTimeout(
        scope !== 'rent',
        'detail',
        params,
        controller.signal,
      )
      if (
        controller.signal.aborted ||
        selected.value !== id ||
        market.value !== scope
      )
        return
      // Detail reads ignore inventory filters. A pasted link or a reused
      // portal ID must validate independently, even with a cached card.
      if (businessSelector) {
        const ad = result.offers[0]
        if (!ad || key(ad) !== id || !allowed(ad)) return resetSelection()
      }
      details.value = result
    } catch {
      // Keep the loaded card or saved-search result visible when details fail.
    } finally {
      if (!controller.signal.aborted) detailsLoading.value = false
    }
  })

  return {
    selected,
    eventId,
    current,
    selectedEvents,
    selectedEvent,
    detailsLoading,
    openBriefListing,
    openEvent,
    resetSelection,
  }
}
