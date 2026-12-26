import { onScopeDispose, watch, type Ref } from 'vue'
import { fetchMarketPageWithTimeout, localDay, watchFilters } from '@/api/monitor'
import { applyMarketCursor } from '@/api/marketPagination'
import { monitorParams, type PropertyMarket } from '@/api/monitorLink'
import type { Preferences } from './useReview'

export function useMarketAlerts(
  market: Ref<PropertyMarket>,
  prefs: Ref<Preferences>,
  previous: Ref<number>,
) {
  let request: AbortController | undefined

  function cancelAlerts() {
    request?.abort()
    request = undefined
  }

  // Account changes and updates from another tab replace the preference object.
  watch([market, prefs], cancelAlerts, { flush: 'sync' })
  onScopeDispose(cancelAlerts)

  function resetAlerts() {
    cancelAlerts()
    prefs.value.alertSince = Date.now()
    prefs.value.alertCursor = undefined
    prefs.value.alertThrough = undefined
    prefs.value.digestDate = undefined
    prefs.value.pending = []
  }

  async function refreshAlerts() {
    const p = prefs.value
    if (request || !p.alerts || p.alerts === 'off') return
    if (!p.stars.length && !p.searches.length) return
    const now = Date.now()
    const today = localDay(now)
    if (p.alerts === 'daily' && !p.alertCursor && p.digestDate === today) return

    const since = p.alertSince ?? (previous.value || now)
    const through = p.alertThrough ?? now
    const params = monitorParams(market.value)
    params.set('published_from', new Date(since).toISOString())
    params.set('published_through', new Date(through).toISOString())
    watchFilters(params, p.stars, p.searches)
    applyMarketCursor(params, p.alertCursor)

    const controller = new AbortController()
    request = controller
    try {
      const activity = await fetchMarketPageWithTimeout(
        market.value !== 'rent',
        'activity',
        params,
        controller.signal,
      )
      if (controller.signal.aborted || p !== prefs.value) return
      p.pending = [
        ...new Set([
          ...(p.pending ?? []),
          ...activity.events.map((event) => event.id),
        ]),
      ]
      // Fetch one page per refresh. Keep both bounds fixed across visits until
      // the last page advances the checkpoint and completes the daily digest.
      p.alertCursor = activity.next_event
      p.alertThrough = activity.next_event ? through : undefined
      p.alertSince = activity.next_event ? since : through
      if (!activity.next_event) p.digestDate = today
    } catch {
      // The next refresh retries from the saved checkpoint.
    } finally {
      if (request === controller) request = undefined
    }
  }

  return { resetAlerts, refreshAlerts, cancelAlerts }
}
