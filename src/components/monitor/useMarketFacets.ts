import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { category, type AddressOffer } from '@/api/adresLocations'
import {
  fetchMarketPageWithTimeout,
  marketFilters,
  type Filters,
  type MarketPage,
} from '@/api/monitor'
import { monitorParams, type PropertyMarket } from '@/api/monitorLink'

export function useMarketFacets(
  market: Ref<PropertyMarket>,
  filters: Ref<Filters>,
  data: Ref<MarketPage | undefined>,
  cards: Ref<AddressOffer[]>,
) {
  const cityTypes = shallowRef<string[]>([])
  const cityDistricts = shallowRef<string[]>([])
  const settlements = shallowRef<MarketPage['areas']>()
  const settlementsFailed = ref(false)
  const requestedAreas = ref(false)
  const overviewAreas = shallowRef<MarketPage['areas']>()
  const areasFailed = ref(false)
  let facetRequest: AbortController | undefined
  let areaRequest: AbortController | undefined

  const types = computed(() => {
    const names = new Set(cityTypes.value)
    for (const card of cards.value) names.add(category(card))
    for (const row of data.value?.by_type ?? []) names.add(row.category)
    return [...names].sort()
  })

  const districts = computed(() => {
    const names = new Set(cityDistricts.value)
    for (const area of data.value?.areas ?? []) names.add(area.neighborhood)
    for (const card of cards.value) {
      if (card.neighborhood) names.add(card.neighborhood)
    }
    for (const row of data.value?.districts ?? []) names.add(row.name)
    for (const trend of data.value?.trends ?? []) {
      for (const row of trend.districts) names.add(row.district)
    }
    if (filters.value.district) names.add(filters.value.district)
    return [...names].sort()
  })

  function resetFacets() {
    facetRequest?.abort()
    facetRequest = undefined
    areaRequest?.abort()
    areaRequest = undefined
    cityTypes.value = []
    cityDistricts.value = []
    settlements.value = undefined
    settlementsFailed.value = false
    overviewAreas.value = undefined
    areasFailed.value = false
  }
  onScopeDispose(resetFacets)

  // Facets describe the whole market, independent of filters or pagination.
  async function loadFacets() {
    if (cityTypes.value.length || settlements.value || facetRequest) return
    const scope = market.value
    const request = new AbortController()
    facetRequest = request
    settlementsFailed.value = false
    try {
      const result = await fetchMarketPageWithTimeout(
        scope !== 'rent',
        'facets',
        monitorParams(scope),
        request.signal,
      )
      if (request.signal.aborted) return
      if (scope === 'houses') {
        settlements.value = result.areas ?? []
      } else {
        cityTypes.value = (result.types ?? []).map((property_type) =>
          category({ property_type }),
        )
        cityDistricts.value = (result.areas ?? []).map(
          (area) => area.neighborhood,
        )
      }
    } catch {
      // City options can still come from the loaded cards and aggregates.
      if (scope === 'houses' && !request.signal.aborted)
        settlementsFailed.value = true
    } finally {
      if (facetRequest === request) facetRequest = undefined
    }
  }

  // Overview counts follow the current city filters and publication.
  watch(
    [requestedAreas, filters, market, () => data.value?.version],
    async ([open, selected, scope], _, cleanup) => {
      overviewAreas.value = undefined
      areasFailed.value = false
      if (!open || scope === 'houses') return
      const request = new AbortController()
      areaRequest = request
      cleanup(() => request.abort())
      try {
        const result = await fetchMarketPageWithTimeout(
          scope === 'sale',
          'areas',
          marketFilters(selected),
          request.signal,
        )
        if (!request.signal.aborted) overviewAreas.value = result.areas ?? []
      } catch {
        if (!request.signal.aborted) areasFailed.value = true
      } finally {
        if (areaRequest === request) areaRequest = undefined
      }
    },
    { deep: true },
  )

  return {
    types,
    districts,
    settlements,
    settlementsFailed,
    requestedAreas,
    overviewAreas,
    areasFailed,
    loadFacets,
    resetFacets,
  }
}
