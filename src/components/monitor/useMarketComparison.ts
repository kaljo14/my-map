import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import {
  previousActivity,
  type AnalyticsActivity,
  type AnalyticsRange,
} from '@/api/analytics'
import { comparisonParams, marketRange } from '@/api/marketPeriod'
import { fetchMarketPageWithTimeout } from '@/api/monitor'
import type { MarketSnapshot } from './useMarketFeed'

export function useMarketComparison(
  analytics: Ref<MarketSnapshot | undefined>,
) {
  const compare = ref(false)
  const comparing = ref(false)
  const comparisonFailed = ref(false)
  const priorMarket = shallowRef<AnalyticsActivity>()
  const priorRange = shallowRef<AnalyticsRange>()
  const priorHistoryQuery = shallowRef<URLSearchParams>()
  const historyQuery = computed(() => analytics.value?.params)
  const analyticsRange = computed(() => {
    const snapshot = analytics.value
    return snapshot && marketRange(snapshot.params, snapshot.at)
  })

  watch([compare, analytics], async ([enabled, snapshot], _, cleanup) => {
    priorMarket.value = undefined
    priorRange.value = undefined
    priorHistoryQuery.value = undefined
    comparisonFailed.value = false
    comparing.value = false
    if (!enabled || !snapshot || !analyticsRange.value) return

    const controller = new AbortController()
    cleanup(() => controller.abort())
    try {
      const { data, params, period, sale, at } = snapshot
      const prior = comparisonParams(params, analyticsRange.value, period, at)
      priorRange.value = marketRange(prior, at)
      const embedded = previousActivity(data, params, prior)
      if (embedded) {
        priorMarket.value = embedded
        if (data.coverage) priorHistoryQuery.value = prior
        return
      }

      comparing.value = true
      const query = new URLSearchParams(prior)
      query.set('part', 'comparison')
      const result = await fetchMarketPageWithTimeout(
        sale,
        'analytics',
        query,
        controller.signal,
      )
      if (controller.signal.aborted) return
      priorMarket.value = result
      if (result.coverage) priorHistoryQuery.value = prior
    } catch {
      if (!controller.signal.aborted) comparisonFailed.value = true
    } finally {
      if (!controller.signal.aborted) comparing.value = false
    }
  })

  return {
    compare,
    comparing,
    comparisonFailed,
    analyticsRange,
    historyQuery,
    priorMarket,
    priorRange,
    priorHistoryQuery,
  }
}
