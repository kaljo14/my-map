import { reactive, shallowRef, type Ref } from 'vue'
import { fetchMarketPage, key } from '@/api/monitor'
import type { AddressOffer, RentPoint } from '@/api/adresLocations'
import { businessSelector } from '@/businessSelector'
import { isCommercialOffer } from './commercialListings'

type Listing = Pick<AddressOffer, 'source' | 'offer_id' | 'property_type'>

export function useOfferHistories(sale: Ref<boolean>, onError?: (error: unknown) => void, oblast?: Ref<boolean>) {
  const offerHistories = shallowRef(new Map<string, RentPoint[]>())
  const historyLoading = reactive(new Map<string, AbortController>())
  const historyError = reactive(new Set<string>())

  function cancelHistory() {
    for (const controller of historyLoading.values()) controller.abort()
    historyLoading.clear()
  }
  function clearHistory() {
    cancelHistory()
    offerHistories.value = new Map()
    historyError.clear()
  }

  async function loadHistory(offer: Listing) {
    if (businessSelector && !isCommercialOffer(offer)) return
    const id = key(offer)
    if (offerHistories.value.has(id) || historyLoading.has(id)) return
    const controller = new AbortController()
    historyLoading.set(id, controller)
    const timer = setTimeout(() => controller.abort(), 8000)
    historyError.delete(id)
    try {
      const next = await fetchMarketPage(sale.value, 'detail', new URLSearchParams({
        ...(oblast?.value ? { region: 'oblast' } : {}),
        offer_source: offer.source ?? 'address', offer: String(offer.offer_id),
      }), controller.signal)
      if (historyLoading.get(id) !== controller) return
      const ad = next.offers.find(o => key(o) === id)
      if (!ad || controller.signal.aborted || (businessSelector && !isCommercialOffer(ad, offer.property_type)))
        throw Error('Listing history unavailable')
      offerHistories.value = new Map(offerHistories.value).set(id, ad.history ?? [])
    } catch (error) {
      if (historyLoading.get(id) === controller) {
        historyError.add(id)
        onError?.(error)
      }
    } finally {
      clearTimeout(timer)
      if (historyLoading.get(id) === controller) historyLoading.delete(id)
    }
  }

  return { offerHistories, historyLoading, historyError, loadHistory, cancelHistory, clearHistory }
}
