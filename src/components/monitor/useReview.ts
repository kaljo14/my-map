import { businessSelector } from '@/businessSelector'
import { ref, watch, type Ref } from 'vue'
import { accountId, userProfile } from '@/services/auth'
import type { SearchFilters, MarketCursor } from '@/api/monitor'
import type { PropertyMarket } from '@/api/monitorLink'

export interface SavedSearch extends SearchFilters {
  id: string
  name: string
  format?: string
  requirements?: string
  since?: number
  reviewedThrough?: number
}

export const initialReviewStart = () => Date.now() - 7 * 86400000

export interface Preferences {
  reviewed: string[]
  stars: string[]
  searches: SavedSearch[]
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

function readPreferences(raw: string | null): Preferences {
  const saved = { ...blank(), ...JSON.parse(raw || 'null') }
  if (!Array.isArray(saved.searches) || !saved.searches.every((s: SavedSearch) => s?.filters && typeof s.name === 'string')) {
    throw Error('Invalid saved searches')
  }
  // Freeze the initial window once. Visiting another page updates last.
  for (const search of saved.searches) {
    search.id ??= crypto.randomUUID()
    search.since ??= saved.last || initialReviewStart()
  }
  return saved
}

export function useReview(market: Ref<PropertyMarket>) {
  const prefs = ref(blank())
  const error = ref(false)
  const previous = ref(0)
  const pastIds = ref<Set<string>>()
  const visits = new Map<string, Pick<Preferences, 'last' | 'seenEvents'>>()
  const suffix = () => (businessSelector ? '.business.' : '.') + market.value
  const storageKey = () => accountId.value
    ? 'lonctus.monitor.v2.' + accountId.value + suffix()
    : import.meta.env?.VITE_LOCAL_GUEST === true ? 'lonctus.monitor.v1.guest' + suffix() : ''
  watch(
    storageKey,
    (id, _, cleanup) => {
      let saved: Preferences
      error.value = false
      try {
        const legacy = userProfile.value?.email || userProfile.value?.username
        const raw = id && (localStorage.getItem(id) ??
          (legacy && legacy !== 'guest' ? localStorage.getItem('lonctus.monitor.v1.' + legacy + suffix()) : null))
        saved = readPreferences(raw)
      } catch {
        saved = blank()
        error.value = true
      }
      if (!visits.has(id)) visits.set(id, { last: saved.last, seenEvents: saved.seenEvents })
      const visit = visits.get(id)!
      previous.value = visit.last
      pastIds.value = visit.seenEvents ? new Set(visit.seenEvents) : undefined
      prefs.value = saved
      if (!id || error.value) return
      // Bind the writer to this account and market even on synchronous switches.
      let syncing = false
      const stop = watch(prefs, (value) => {
        if (syncing) return
        try {
          localStorage.setItem(id, JSON.stringify(value))
          error.value = false
        } catch {
          error.value = true
        }
      }, { deep: true, flush: 'sync', immediate: true })
      // Another tab can mark a period reviewed. A later market refresh here
      // must not write the old checkpoint over it.
      function sync(event: StorageEvent) {
        if (event.key !== id && event.key !== null) return
        syncing = true
        try {
          const next = readPreferences(localStorage.getItem(id))
          if (JSON.stringify(next.searches) === JSON.stringify(prefs.value.searches)) next.searches = prefs.value.searches
          prefs.value = next
          error.value = false
        } catch {
          error.value = true
        } finally {
          syncing = false
        }
      }
      if (typeof window !== 'undefined') window.addEventListener('storage', sync)
      cleanup(() => {
        stop()
        if (typeof window !== 'undefined') window.removeEventListener('storage', sync)
      })
    },
    { immediate: true, flush: 'sync' },
  )
  function toggle(list: string[], id: string) {
    const i = list.indexOf(id)
    if (i < 0) list.push(id)
    else list.splice(i, 1)
  }
  return { prefs, error, previous, pastIds, toggle }
}
