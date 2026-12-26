import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { category, type AddressOffer } from '@/api/adresLocations'
import {
  fetchMarketPageWithTimeout,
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
  const filteredAreas = shallowRef<MarketPage['areas']>()
  const filteredAreasFailed = ref(false)
  const areaRevision = ref(0)
  // The regional menu and map share the same request unless a property
  // filter is active. The selected settlement only limits the results pane.
  const areaParams = computed(() =>
    requestedAreas.value
      ? monitorParams(market.value, filters.value)
      : undefined,
  )
  const useSettlements = computed(
    () =>
      market.value === 'houses' &&
      areaParams.value?.size === monitorParams('houses').size,
  )
  const overviewAreas = computed(() =>
    useSettlements.value ? settlements.value : filteredAreas.value,
  )
  const areasFailed = computed(() =>
    useSettlements.value ? settlementsFailed.value : filteredAreasFailed.value,
  )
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
    filteredAreas.value = undefined
    filteredAreasFailed.value = false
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

  function retryAreas() {
    areaRevision.value++
  }

  watch(
    [market, () => data.value?.version],
    ([scope, version], [previousScope, previous]) => {
      if (scope !== previousScope) return
      if (scope === 'houses') {
        // The first inventory page arrives alongside the initial facet reads.
        // Only a subsequent publication invalidates those counts.
        if (previous == null || version == null) return
        if (settlements.value || facetRequest) {
          facetRequest?.abort()
          facetRequest = undefined
          settlements.value = undefined
          void loadFacets()
        }
      }
      retryAreas()
    },
  )

  watch(
    [areaParams, market, areaRevision],
    async ([params, scope], _, cleanup) => {
      filteredAreas.value = undefined
      filteredAreasFailed.value = false
      if (!params) return
      if (useSettlements.value) return loadFacets()
      const request = new AbortController()
      areaRequest = request
      cleanup(() => request.abort())
      try {
        const result = await fetchMarketPageWithTimeout(
          scope !== 'rent',
          scope === 'houses' ? 'facets' : 'areas',
          params,
          request.signal,
        )
        if (!request.signal.aborted) filteredAreas.value = result.areas ?? []
      } catch {
        if (!request.signal.aborted) filteredAreasFailed.value = true
      } finally {
        if (areaRequest === request) areaRequest = undefined
      }
    },
  )

  return {
    types,
    districts,
    settlements,
    settlementsFailed,
    requestedAreas,
    overviewAreas,
    areasFailed,
    retryAreas,
    loadFacets,
    resetFacets,
  }
}
