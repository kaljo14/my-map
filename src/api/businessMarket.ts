import type { LocationQuery } from 'vue-router'
import { commercialKind, commercialSearches } from '@/composables/commercialListings'
import { readMonitor } from './monitorLink'

export function readBusinessMarket(query: LocationQuery, now: number, section: string) {
  const market = query.market === 'sale' ? 'sale' : 'rent'
  const cityQuery: LocationQuery = { ...query, market }
  delete cityQuery.houses
  delete cityQuery.region
  const state = readMonitor(cityQuery, now, section)
  state.filters.type = commercialKind(state.filters.type)
  return state
}

export function scopeBusinessQuery(params: URLSearchParams) {
  const type = commercialKind(params.get('type') ?? '')
  if (type) params.set('type', type)
  else {
    params.delete('type')
    // Saved searches and stars already carry an independent commercial scope.
    if (!params.has('allowed_types')) params.set('searches', commercialSearches)
  }
  params.delete('region')
  params.delete('settlement')
  return params
}
