import { ref, shallowRef, watch } from 'vue'
import { fetchHistory, type HistoricalRate } from '@/api/monitor'
import { historyWindow, type AnalyticsActivity } from '@/api/analytics'

export function useMarketHistory(
  query: () => URLSearchParams | undefined, sale: () => boolean,
  market: () => AnalyticsActivity | undefined, portalCount: () => number,
) {
  const rows = shallowRef<HistoricalRate[]>([])
  const status = ref<'idle' | 'unsupported' | 'empty' | 'loading' | 'ready' | 'failed'>('idle')
  const retry = ref(0)
  watch([query, sale, retry], async ([params, buying], _, cleanup) => {
    rows.value = []
    status.value = 'idle'
    const activity = market()
    if (!params || !activity) return
    const window = historyWindow(params, activity, portalCount())
    if (typeof window === 'string') {
      status.value = window
      return
    }
    status.value = 'loading'
    const request = new AbortController()
    cleanup(() => request.abort())
    try {
      const history = await fetchHistory(buying, params, AbortSignal.any([
        request.signal, AbortSignal.timeout(30000),
      ]), window)
      if (!request.signal.aborted) {
        rows.value = history
        status.value = 'ready'
      }
    } catch {
      if (!request.signal.aborted) status.value = 'failed'
    }
  }, { immediate: true })
  return { rows, status, reload: () => retry.value++ }
}
