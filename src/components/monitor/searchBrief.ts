import { computed, onScopeDispose, ref, shallowRef } from 'vue'
import { districtOptions } from '@/api/districts'
import {
  fetchMarketPage,
  key,
  marketSummary,
  searchesFit,
  watchFilters,
  type Filters,
  type MarketCursor,
  type MarketPage,
  type SearchFilters,
} from '@/api/monitor'
import { applyMarketCursor } from '@/api/marketPagination'
import type { AddressOffer } from '@/api/adresLocations'
import { initialReviewStart, type SavedSearch } from './useReview'

export function makeBrief(name: string, filters: Filters, extras: string[], format: string, requirements: string) {
  const districts = districtOptions([filters.district, ...extras])
  const saved = { ...filters, district: districts.length === 1 ? districts[0]! : '' }
  // Vue number inputs produce numbers. Keep zero bounds distinct from blanks.
  for (const field of ['min', 'max_area', 'min_price', 'max', 'min_rate', 'rate'] as const) {
    saved[field] = String(filters[field] ?? '')
  }
  saved.polygon = filters.polygon.map(([lng, lat]) => [lng, lat])
  return {
    name: name.trim(),
    format: format.trim(),
    requirements: requirements.trim(),
    districts,
    filters: saved,
  }
}

export function briefError(searches: SavedSearch[], brief: SearchFilters) {
  const f = brief.filters
  for (const [low, high] of [
    [f.min, f.max_area],
    [f.min_price, f.max],
    [f.min_rate, f.rate],
  ]) {
    if (
      [low, high].some((n) => n !== '' && (!Number.isFinite(Number(n)) || Number(n) < 0)) ||
      (low !== '' && high !== '' && Number(low) > Number(high))
    ) {
      return 'Check the minimum and maximum values.'
    }
  }
  if (!searchesFit([...searches, brief]))
    return 'Search limit reached. Remove a saved search or use fewer neighborhoods or map points.'
  return ''
}

export function useBriefReview(brief: SavedSearch, sale: boolean, fetchPage = fetchMarketPage) {
  const summary = shallowRef<MarketPage>()
  const rows = shallowRef<{ event: MarketPage['events'][number]; offer: AddressOffer }[]>([])
  const inventory = shallowRef<AddressOffer[]>([])
  const afterEvent = shallowRef<MarketCursor>()
  const afterOffer = shallowRef<MarketCursor>()
  const busy = ref(false)
  const failed = ref(false)
  const through = ref(0)
  const from = ref(0)
  const active = computed(() => summary.value && marketSummary(summary.value).active)
  const total = computed(() => {
    const page = summary.value
    if (!page?.covered || !page.counts) return null
    const values = Object.values(page.counts)
    if (!values.every((n) => Number.isSafeInteger(n) && n >= 0)) return null
    return page.baseline_only && !values.length ? null : values.reduce((sum, n) => sum + n, 0)
  })
  // Only checkpoint the publication interval the user actually loaded, even
  // if another scan finishes while they are reading. Alert state is separate.
  const canReview = computed(
    () =>
      !busy.value &&
      !failed.value &&
      !afterEvent.value &&
      total.value === rows.value.length &&
      through.value > from.value &&
      through.value > (brief.reviewedThrough ?? 0),
  )

  let request: AbortController | undefined
  function reset() {
    request?.abort()
    request = undefined
    summary.value = afterEvent.value = afterOffer.value = undefined
    inventory.value = []
    rows.value = []
    busy.value = failed.value = false
  }
  onScopeDispose(reset)

  async function load(view: 'summary' | 'activity' | 'inventory') {
    if (view === 'summary') {
      reset()
      through.value = Date.now()
      from.value = brief.reviewedThrough ?? brief.since ?? initialReviewStart()
    } else {
      if (busy.value || !summary.value || failed.value) return
      if (view === 'activity' && !afterEvent.value) return
      if (view === 'inventory' && inventory.value.length && !afterOffer.value) return
    }
    const controller = (request = new AbortController())
    busy.value = true
    try {
      const params = new URLSearchParams()
      watchFilters(params, [], [brief])
      // Coverage is scoped by the top-level source in the market API.
      if (brief.filters.source) params.set('source', brief.filters.source)
      if (view !== 'inventory') {
        params.set('published_from', new Date(from.value).toISOString())
        params.set('published_through', new Date(through.value).toISOString())
      }
      const cursor = view === 'inventory' ? afterOffer.value : afterEvent.value
      applyMarketCursor(params, cursor)
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
      const page = await fetchPage(sale, view, params, signal)
      if (controller.signal.aborted) return
      if (summary.value && summary.value.version !== page.version) throw Error('Inventory changed')
      if (view === 'inventory') {
        const all = [...inventory.value, ...page.offers]
        if (
          new Set(all.map(key)).size !== all.length ||
          (page.next_offer && !page.offers.length) ||
          (!page.next_offer && active.value != null && all.length !== active.value)
        )
          throw Error('Incomplete inventory')
        inventory.value = all
        afterOffer.value = page.next_offer
      } else {
        if (view === 'summary') summary.value = page
        const ads = new Map(page.offers.map((offer) => [key(offer), offer]))
        const all = [
          ...rows.value,
          ...page.events.map((event) => {
            const offer = ads.get(key(event))
            if (!offer) throw Error('Missing listing')
            return { offer, event }
          }),
        ]
        if (
          new Set(all.map((row) => row.event.id)).size !== all.length ||
          (page.next_event && !page.events.length) ||
          (!page.next_event && total.value != null && all.length !== total.value)
        )
          throw Error('Incomplete changes')
        rows.value = all
        afterEvent.value = page.next_event
      }
    } catch {
      if (!controller.signal.aborted) failed.value = true
    } finally {
      if (request === controller) busy.value = false
    }
  }

  return {
    summary,
    rows,
    inventory,
    afterEvent,
    afterOffer,
    total,
    active,
    from,
    through,
    busy,
    failed,
    canReview,
    load,
    reset,
  }
}
