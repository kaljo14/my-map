import { computed, onScopeDispose, ref, shallowRef, type Ref } from 'vue'
import { ListingsRequestError } from '@/api/adresLocations'
import {
  fetchMarketPageWithTimeout,
  type MarketPage,
  type MarketView,
} from '@/api/monitor'
import { monitorParams, type PropertyMarket } from '@/api/monitorLink'
import { applyMarketCursor, mergeMarketPage } from '@/api/marketPagination'

interface FeedOptions {
  market: Ref<PropertyMarket>
  view: Ref<MarketView>
  period: Ref<string>
  invalidDates: Ref<boolean>
  query: (view: MarketView, now: number) => URLSearchParams
  onPage: (at: number) => void
  onRefresh: () => void
}

// Keep the successful request and its response together. Pagination and
// analytics must use the original filters and clock, even after a failed retry.
export interface MarketSnapshot {
  data: MarketPage
  params: URLSearchParams
  sale: boolean
  period: string
  at: number
  view: MarketView
}

export function useMarketFeed(options: FeedOptions) {
  const snapshot = shallowRef<MarketSnapshot>()
  const data = computed(() => snapshot.value?.data)
  const stale = ref(false)
  const loadedView = computed(() =>
    stale.value ? undefined : snapshot.value?.view,
  )
  const analytics = computed(() =>
    loadedView.value === 'analytics' ? snapshot.value : undefined,
  )
  const pageCursor = computed(() =>
    loadedView.value
      ? (data.value?.next_event ?? data.value?.next_offer)
      : undefined,
  )
  const error = ref(false)
  const busy = ref(false)
  const now = ref(Date.now())
  let request: AbortController | undefined
  let refreshTimer: ReturnType<typeof setTimeout> | undefined
  let neighborhoodRequest = false

  function cancel() {
    clearTimeout(refreshTimer)
    request?.abort()
    request = undefined
  }
  onScopeDispose(cancel)

  function queueRefresh() {
    cancel()
    // Keep the previous page mounted but hide its cards and totals.
    stale.value = true
    error.value = false
    busy.value = !options.invalidDates.value
    refreshTimer = setTimeout(refresh, 220)
  }

  function reset() {
    snapshot.value = undefined
    neighborhoodRequest = false
    queueRefresh()
  }

  function refresh() {
    return load('refresh')
  }

  function more() {
    if (pageCursor.value && !busy.value) return load('more')
  }

  function resume() {
    if (document.hidden) return
    now.value = Date.now()
    if (
      busy.value ||
      request ||
      options.view.value !== 'summary' ||
      options.invalidDates.value
    )
      return
    // Events can age out of a rolling window without a new publication.
    const rolling =
      data.value?.covered && !['custom', 'all'].includes(options.period.value)
    return loadedView.value !== 'summary' || error.value || rolling
      ? refresh()
      : load('version')
  }

  async function load(action: 'refresh' | 'more' | 'version'): Promise<void> {
    cancel()
    if (options.invalidDates.value) {
      busy.value = false
      return
    }
    const controller = new AbortController()
    request = controller
    const previous = action === 'more' ? snapshot.value : undefined
    const view =
      action === 'version' ? 'version' : (previous?.view ?? options.view.value)
    const sale = options.market.value !== 'rent'
    const at = previous?.at ?? Date.now()
    const period = previous?.period ?? options.period.value
    busy.value = action !== 'version'
    try {
      const params =
        view === 'version'
          ? monitorParams(options.market.value)
          : (previous?.params ?? options.query(view, at))
      neighborhoodRequest = params.get('cluster') === 'neighborhood'
      const query = new URLSearchParams(params)
      if (previous) applyMarketCursor(query, pageCursor.value)
      if (view === 'analytics') query.set('part', 'overview')
      const result = await fetchMarketPageWithTimeout(
        sale,
        view,
        query,
        controller.signal,
      )
      if (controller.signal.aborted) return

      if (view === 'version') {
        const current = snapshot.value
        if (!current || current.data.version !== result.version)
          return refresh()
        const { scan_status, scan_progress } = result
        snapshot.value = {
          ...current,
          data: { ...current.data, scan_status, scan_progress },
        }
      } else {
        if (previous && previous.data.version !== result.version)
          return refresh()
        const page = mergeMarketPage(
          previous?.data,
          result,
          'offers-and-events',
        )
        snapshot.value = { data: page, params, sale, period, at, view }
        stale.value = false
        now.value = Date.now()
        options.onPage(now.value)
      }
      error.value = false
      if (!previous) options.onRefresh()
    } catch (failure) {
      if (controller.signal.aborted) return
      if (
        failure instanceof ListingsRequestError &&
        [401, 403].includes(failure.status)
      ) {
        snapshot.value = undefined
      }
      error.value = true
    } finally {
      if (request === controller) {
        request = undefined
        busy.value = false
      }
    }
  }

  // Whole-neighborhood totals are independent of panning.
  const hasNeighborhoodCounts = () => neighborhoodRequest && !error.value
  return {
    data,
    loadedView,
    pageCursor,
    analytics,
    error,
    busy,
    now,
    refresh,
    more,
    resume,
    queueRefresh,
    reset,
    hasNeighborhoodCounts,
  }
}
