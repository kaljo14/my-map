import { ref, shallowRef, watch } from 'vue'
import { fetchMarketPageWithTimeout, type MarketPage } from '@/api/monitor'
import { applyMarketCursor, mergeMarketPage } from '@/api/marketPagination'

export function useRegionalSales() {
  const type = ref('')
  const settlement = ref('')
  const settlements = shallowRef<NonNullable<MarketPage['areas']>>([])
  const page = shallowRef<MarketPage>()
  const loading = ref(false)
  const failed = ref(false)
  const retry = ref(0)
  let controller: AbortController
  watch([type, settlement, retry], (_, __, cleanup) => {
    controller = new AbortController()
    cleanup(() => controller.abort())
    page.value = undefined
    void load(controller.signal)
  }, { immediate: true })

  function loadMore() {
    if (!loading.value && page.value?.next_offer) void load(controller.signal, page.value)
  }

  async function load(signal: AbortSignal, previous?: MarketPage) {
    loading.value = true
    failed.value = false
    const params = new URLSearchParams({ region: 'oblast', limit: '10' })
    if (type.value) params.set('type', type.value)
    if (settlement.value) params.set('settlement', settlement.value)
    applyMarketCursor(params, previous?.next_offer)
    try {
      const result = await fetchMarketPageWithTimeout(true, 'inventory', params, signal)
      if (signal.aborted) return
      if (previous && previous.version !== result.version) {
        retry.value++
        return
      }
      page.value = mergeMarketPage(previous, result, 'offers')
    } catch {
      if (!signal.aborted) failed.value = true
    } finally {
      if (!signal.aborted) loading.value = false
    }
  }

  const facetsFailed = ref(false)
  watch(retry, async (_, __, cleanup) => {
    const controller = new AbortController()
    cleanup(() => controller.abort())
    facetsFailed.value = false
    try {
      const result = await fetchMarketPageWithTimeout(true, 'facets', new URLSearchParams({ region: 'oblast' }),
        controller.signal)
      if (!controller.signal.aborted) settlements.value = result.areas ?? []
    } catch {
      if (!controller.signal.aborted) facetsFailed.value = true
    }
  }, { immediate: true })

  return { type, settlement, settlements, page, loading, failed, facetsFailed, loadMore, refresh: () => retry.value++ }
}
