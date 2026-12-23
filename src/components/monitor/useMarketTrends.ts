import { ref, shallowRef, watch } from 'vue'
import { fetchMarketPage, type MarketPage } from '@/api/monitor'

export function useMarketTrends(props: { market: MarketPage; sale: boolean; historyQuery?: URLSearchParams }) {
  const open = ref(false)
  const rows = shallowRef<MarketPage['trends']>()
  const status = ref<'idle' | 'loading' | 'failed' | 'stale'>('idle')
  const retry = ref(0)
  watch([() => props.market, () => props.historyQuery, () => props.sale, open, retry],
    async ([market, params, sale, expanded], [oldMarket, oldParams, oldSale], cleanup) => {
      // Keep results for repeated opens of this overview only. Older APIs
      // return the full data even when part=overview was requested.
      if (market !== oldMarket || params !== oldParams || sale !== oldSale) rows.value = market.trends
      status.value = 'idle'
      if (!expanded || !params || rows.value) return
      status.value = 'loading'
      const request = new AbortController()
      cleanup(() => request.abort())
      try {
        const query = new URLSearchParams(params)
        query.set('part', 'trends')
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15000)])
        const result = await fetchMarketPage(sale, 'analytics', query, signal)
        signal.throwIfAborted()
        if (result.version !== market.version) {
          status.value = 'stale'
          return
        }
        if (!result.trends) throw Error('Missing market trends')
        rows.value = result.trends
        status.value = 'idle'
      } catch {
        if (!request.signal.aborted) status.value = 'failed'
      }
    }, { immediate: true })
  return { open, rows, status, reload: () => retry.value++ }
}
