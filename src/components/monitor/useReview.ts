import { ref, watch, type Ref } from 'vue'
import { userProfile } from '@/services/auth'
import type { Filters, MarketCursor } from '@/api/monitor'

interface Preferences {
  reviewed: string[]
  stars: string[]
  searches: { name: string; filters: Filters }[]
  analytics?: { name: string; query: Record<string, string>; compare: boolean }[]
  notes: Record<string, string>
  last: number
  seenEvents?: string[]
  alerts?: 'live' | 'daily' | 'off'
  alertSince?: number
  alertThrough?: number
  alertCursor?: MarketCursor
  digestDate?: string
  pending?: string[]
}
function blank(): Preferences {
  return { alerts: 'off', reviewed: [], stars: [], searches: [], notes: {}, last: 0 }
}

export function useReview(sale: Ref<boolean>) {
  const prefs = ref(blank())
  const error = ref(false)
  const previous = ref(0)
  const pastIds = ref<Set<string>>()
  const visits = new Map<string, Preferences>()
  const storageKey = () =>
    'lonctus.monitor.v1.' +
    (userProfile.value?.email || userProfile.value?.username || 'guest') +
    (sale.value ? '.sale' : '.rent')
  watch(
    storageKey,
    (id) => {
      let saved = blank()
      try {
        saved = { ...saved, ...JSON.parse(localStorage.getItem(id) || 'null') }
      } catch {
        error.value = true
      }
      if (!visits.has(id)) visits.set(id, { ...saved })
      const visit = visits.get(id)!
      previous.value = visit.last
      pastIds.value = visit.seenEvents ? new Set(visit.seenEvents) : undefined
      prefs.value = saved
    },
    { immediate: true, flush: 'sync' },
  )
  watch(
    prefs,
    (value) => {
      try {
        localStorage.setItem(storageKey(), JSON.stringify(value))
      } catch {
        error.value = true
      }
    },
    { deep: true },
  )
  function toggle(list: string[], id: string) {
    const i = list.indexOf(id)
    if (i < 0) list.push(id)
    else list.splice(i, 1)
  }
  return { prefs, error, previous, pastIds, toggle }
}
