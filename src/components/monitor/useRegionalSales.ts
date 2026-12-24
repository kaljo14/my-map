import { ref, shallowRef, watch, type Ref } from 'vue'
import { fetchMarketPage, key, type MarketPage } from '@/api/monitor'

export function useRegionalSales(initialType = '', area?: Ref<string>) {
  const type = ref(initialType)
  const settlement = area ?? ref('')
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
    if (area && !area.value) {
      loading.value = failed.value = false
      return
    }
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
    if (settlement.value && !(area && settlement.value === 'all')) params.set('settlement', settlement.value)
    for (const [name, value] of Object.entries(previous?.next_offer ?? {})) params.set(name, value)
    try {
      const result = await fetchMarketPage(true, 'inventory', params,
        AbortSignal.any([signal, AbortSignal.timeout(8000)]))
      if (signal.aborted) return
      if (previous && previous.version !== result.version) {
        retry.value++
        return
      }
      if (previous) {
        result.offers = [...new Map([...previous.offers, ...result.offers].map(o => [key(o), o])).values()]
      }
      page.value = result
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
      const result = await fetchMarketPage(true, 'facets', new URLSearchParams({ region: 'oblast', ...(initialType ? { type: initialType } : {}) }),
        AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]))
      if (!controller.signal.aborted) settlements.value = result.areas ?? []
    } catch {
      if (!controller.signal.aborted) facetsFailed.value = true
    }
  }, { immediate: true })

  return { type, settlement, settlements, page, loading, failed, facetsFailed, loadMore, refresh: () => retry.value++ }
}
