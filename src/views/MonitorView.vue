<script setup lang="ts">
import { businessSelector, businessPath } from '@/businessSelector'
import { commercialKind, commercialKinds, commercialLabel, isCommercialOffer } from '@/composables/commercialListings'
import { readBusinessMarket, scopeBusinessQuery } from '@/api/businessMarket'
import LanguageSwitcher from '@/components/LanguageSwitcher.vue'
import { regionalLocale, tr } from '@/language'
import { mdiFormatListBulleted, mdiViewSplitVertical } from '@mdi/js'
import AppLogo from '@/components/ui/AppLogo.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import { marketDestination, monitorParams, readCityMarket, readMonitor, monitorQuery, type PropertyMarket } from '@/api/monitorLink'
import { accountId, isAuthenticated } from '@/services/auth'
import { districtResults, mapResults, type MapPick, type Bounds } from '@/api/mapResults'
import OfferPhoto from '@/components/OfferPhoto.vue'
import TimeOnMarket from '@/components/TimeOnMarket.vue'
import { computed, defineAsyncComponent, defineComponent, h, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  areaLabel,
  category,
  mapOffer,
  matchListings,
  portalName,
  rentLabel,
  sofiaDate,
  type AddressOffer,
  type Portal,
} from '@/api/adresLocations'
import {
  changes,
  defaults,
  eventType,
  marketFilters,
  marketSummary,
  watchFilters,
  key,
  labels,
  localDay,
  matches,
  matchesSearch,
  movement,
  snapshotPrice,
  changeLabel,
  type MarketView,
  type Event,
} from '@/api/monitor'
import { boundaryNames } from '@/api/listingDistricts'
import { houseLocation } from '@/api/houseLocations'
import DistrictSelect from '@/components/ui/DistrictSelect.vue'
import NeighborhoodPrices from '@/components/NeighborhoodPrices.vue'
import NeighborhoodList from '@/components/monitor/NeighborhoodList.vue'
import { shiftDay, validRange } from '@/api/analytics'
import { applyMarketPeriod } from '@/api/marketPeriod'
import { useMarketAlerts } from '@/components/monitor/useMarketAlerts'
import { useMarketComparison } from '@/components/monitor/useMarketComparison'
import { useMarketFeed } from '@/components/monitor/useMarketFeed'
import { useMarketFacets } from '@/components/monitor/useMarketFacets'
import { useOfferSelection } from '@/components/monitor/useOfferSelection'
import { marketAreas } from '@/api/marketAreas'
import MapLoader from '@/components/ui/MapLoader.vue'
import i18n from '@/i18n'
import RegionalSales from '@/components/monitor/RegionalSales.vue'
import ManualListings from '@/components/monitor/ManualListings.vue'
import OfferDrawer from '@/components/monitor/OfferDrawer.vue'
import OfferEvidence from '@/components/monitor/OfferEvidence.vue'
import { commercialTypes, portalOverdue, propertyLabels, typeLabel } from '@/components/monitor/offerEvidence'
import SaveBrief from '@/components/monitor/SaveBrief.vue'
import SearchBrief from '@/components/monitor/SearchBrief.vue'
import MarketStats from '@/components/monitor/MarketStats.vue'
import { useReview } from '@/components/monitor/useReview'
import FollowUpList from '@/components/monitor/FollowUpList.vue'
import { useFollowUps } from '@/components/monitor/useFollowUps'
import ShopSearch from '@/components/monitor/ShopSearch.vue'
import SiteWorkspace from '@/components/sites/SiteWorkspace.vue'
import { fromListing, fromOffer, fromSavedPin } from '@/components/sites/site'
import { newPlan } from '@/components/sites/plan'
import ShopSiteList from '@/components/monitor/ShopSiteList.vue'
import { useShopSites } from '@/components/monitor/useShopSites'
import { readShopFinder, siteFor } from '@/components/monitor/shopSite'

const mapLoader = {
  delay: 0,
  loadingComponent: defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs }) => () => h(MapLoader, {
      class: attrs.class,
      label: i18n.global.t('loading.map'),
    }),
  }),
  errorComponent: () => h('p', { role: 'alert' }, i18n.global.t('loading.mapFailed')),
}
const MarketMap = defineAsyncComponent({
  ...mapLoader, loader: () => import('@/components/monitor/MarketMap.vue'),
})
const HouseMap = defineAsyncComponent({
  ...mapLoader, loader: () => import('@/components/monitor/HouseMap.vue'),
})
const localInspector = import.meta.env.VITE_LOCAL_GUEST === true

const navigation = {
  overview: 'Overview',
  inventory: 'Listings',
  activity: 'Activity',
  watchlist: 'Watchlist',
  analytics: 'Analytics',
}
const route = useRoute()
const router = useRouter()
// The retail workspace shares inventory, offer details and private site records.
// Its route has its own navigation and accepts only shop rental search fields.
const shopFinder = computed(() => route.name === 'shop-finder')
const page = computed<keyof typeof navigation>(() => {
  if (shopFinder.value) return 'inventory'
  if (businessSelector) {
    if (route.name === 'business-sites') return 'watchlist'
    if (route.name === 'business-activity') return 'activity'
    return 'inventory'
  }
  return (route.params.section || 'overview') as keyof typeof navigation
})
const market = ref<PropertyMarket>(shopFinder.value || (businessSelector && route.query.market !== 'sale')
  ? 'rent' : readCityMarket(route.query))
const sale = computed(() => market.value !== 'rent')
const houses = computed(() => market.value === 'houses')
const tabs: (keyof typeof navigation)[] = businessSelector
  ? ['inventory', 'activity', 'watchlist']
  : Object.keys(navigation) as (keyof typeof navigation)[]
const sectionTitle = (id: keyof typeof navigation) => businessSelector && id === 'watchlist' ? tr('Saved sites') : tr(navigation[id])
const { prefs, error: storageError, previous, toggle } = useReview(market)
const { refreshAlerts, resetAlerts, cancelAlerts } = useMarketAlerts(market, prefs, previous)
const { queue, failed: followUpFailed, schedule, finish } = useFollowUps(market)
const { sites, siteSaveFailed, changeSite } = useShopSites()

const houseArea = ref('')
const openedAt = Date.now()
const period = ref('1')
const start = ref(localDay(openedAt - 7 * 86_400_000))
const end = ref(localDay(openedAt))
const filtersOpen = ref(false)
const invalidDates = computed(() => period.value === 'custom' &&
  !validRange({ start: start.value, end: end.value }))
const filters = ref(defaults())
const kind = ref('')
const unread = ref(false)
const watched = ref(false)
const percent = ref('')

const hover = ref('')
const focus = ref<AddressOffer>()
const layouts = [
  { value: 'list', label: 'List', icon: mdiFormatListBulleted },
  { value: 'split', label: 'Split view', icon: mdiViewSplitVertical },
]
const mode = ref('list')
const inventory = ref(true)
const resultsPane = ref<HTMLElement>()
const listings = ref<HTMLElement>()
const bounds = shallowRef<Bounds>()
const picked = shallowRef<MapPick>()
const neighborhood = computed(() => filters.value.district)
const canShowMap = computed(() => page.value === 'inventory' && !shopFinder.value)
const split = computed(() => canShowMap.value && mode.value === 'split')
const cityMap = computed(() => split.value && !houses.value)

const mapView = ref<{ center: [number, number]; zoom: number }>()
const neighborhoodOverview = computed(() => cityMap.value && !!bounds.value &&
  inventory.value && !neighborhood.value && (mapView.value?.zoom ?? 10.7) < 15)

async function chooseLayout(layout: string, event: MouseEvent) {
  const button = event.currentTarget as HTMLButtonElement
  mode.value = layout
  await nextTick()
  // On small screens the filters can leave the newly opened map below the fold.
  if (split.value && button.getBoundingClientRect().bottom > window.innerHeight / 2)
    button.scrollIntoView({ block: 'start' })
}

function marketQuery(view: MarketView, at: number) {
  const params = monitorParams(market.value, filters.value, houseArea.value)
  applyMarketPeriod(params, period.value, { start: start.value, end: end.value }, view === 'analytics', at)
  if (view === 'viewport' && bounds.value) {
    const [west, south, east, north] = bounds.value
    params.set('bounds', [Math.max(-180, west), Math.max(-90, south), Math.min(180, east), Math.min(90, north)].join(','))
    if (neighborhoodOverview.value) params.set('cluster', 'neighborhood')
    else params.set('pins', '1')
  }
  if (kind.value) params.set('kind', kind.value)
  if (percent.value) params.set('percent', percent.value)
  if (page.value === 'watchlist' || watched.value) watchFilters(params, prefs.value.stars, prefs.value.searches)
  if (unread.value) params.set('reviewed', JSON.stringify(prefs.value.reviewed.slice(-1000)))
  return businessSelector ? scopeBusinessQuery(params) : params
}
const pageView = computed<MarketView>(() => {
  switch (page.value) {
    case 'activity': return 'activity'
    case 'analytics': return 'analytics'
    case 'inventory':
      if (!inventory.value) return 'activity'
      return bounds.value && cityMap.value && !neighborhood.value ? 'viewport' : 'inventory'
    case 'watchlist': return 'watchlist'
    default: return 'summary'
  }
})
const {
  data, loadedView, pageCursor, analytics, error, busy, now,
  refresh, more, resume, queueRefresh, reset: resetFeed, hasNeighborhoodCounts,
} = useMarketFeed({
  market, view: pageView, period, invalidDates, query: marketQuery,
  onPage: at => { prefs.value.last = at },
  onRefresh: refreshAlerts,
})
const {
  compare, comparing, comparisonFailed, analyticsRange, historyQuery,
  priorMarket, priorRange, priorHistoryQuery,
} = useMarketComparison(analytics)

const portals = computed<Portal[]>(() => {
  const sources: Portal[] = ['address', 'bgproperties', 'home2u', 'imot']
  if (data.value && ('imoti' in data.value.clocks || 'imoti' in data.value.scan_status ||
    data.value.coverage?.some(row => row.source === 'imoti'))) sources.push('imoti')
  return sources
})
const inWorkspace = (o: AddressOffer) => !businessSelector || isCommercialOffer(o)
const offers = computed(() => (data.value?.offers ?? []).filter(inWorkspace))
const cards = computed(() => [...offers.value, ...(data.value?.archive ?? []).filter(inWorkspace)])
const byKey = computed(() => new Map(cards.value.map((o) => [key(o), o])))
const {
  selected, eventId, current, selectedEvents, selectedEvent, detailsLoading,
  openBriefListing, openEvent, resetSelection,
} = useOfferSelection({ market, data, byKey, shopFinder, routeOffer: () => route.query.offer })
const {
  types, districts, settlements, settlementsFailed, requestedAreas,
  overviewAreas, areasFailed, retryAreas, loadFacets, resetFacets,
} = useMarketFacets(market, filters, data, cards)

const siteBook = ref<InstanceType<typeof SiteWorkspace>>()
const shopPlan = ref(newPlan())
watch([accountId, isAuthenticated],() => { shopPlan.value = newPlan() },{flush:'sync'})
const savedOffer = ref('')
watch(() => siteBook.value?.saved, name => { savedOffer.value = name ? selected.value : '' })

const regionalSales = ref(false)
watch([page, market], () => { regionalSales.value = false })
watch([page, market, split, inventory, regionalSales], () => {
  requestedAreas.value = houses.value && split.value && inventory.value
})
const today = computed(() => localDay(now.value))
const dueCount = computed(() => queue.value.filter(item => item.due <= today.value).length)

let refreshAgain: number
onMounted(() => {
  void refresh()
  refreshAgain = window.setInterval(resume, 180000)
  document.addEventListener('visibilitychange', resume)
})
onUnmounted(() => {
  document.removeEventListener('visibilitychange', resume)
  window.clearInterval(refreshAgain)
})
watch([filters, houseArea, period, start, end, page, inventory, kind, percent, unread, watched], queueRefresh, { deep: true })
watch(() => JSON.stringify([prefs.value.stars, prefs.value.searches.map(s => [s.filters, s.districts])]), () => {
  if (page.value === 'watchlist' || watched.value) queueRefresh()
})
watch(bounds, () => {
  if (pageView.value !== 'viewport') return
  if (neighborhoodOverview.value && hasNeighborhoodCounts()) return
  queueRefresh()
})
watch(cityMap, visible => {
  if (visible) return
  bounds.value = undefined
  focus.value = undefined
  resetMapSelection()
  if (canShowMap.value && !houses.value && inventory.value && !neighborhood.value) queueRefresh()
})
watch([neighborhood, houseArea], () => {
  // A district selected in the list should be framed when the map reopens.
  if (!split.value) mapView.value = undefined
})

const showCommercialTypes = computed(() => businessSelector && page.value === 'inventory')
// The saved-search rules use the listing's neighborhood field for both markets.
const searchFilters = computed(() => houses.value
  ? { ...filters.value, type: 'Houses', district: houseArea.value === 'all' ? '' : houseArea.value }
  : filters.value)
const propertyChips = computed(() => {
  const f = filters.value
  return propertyLabels(f)
    .filter(chip => chip.key !== 'type' || !showCommercialTypes.value || !commercialTypes.some(item => item.type === f.type))
})

function clearEvent() {
  kind.value = ''
  unread.value = false
  watched.value = false
  percent.value = ''
}
function clear() {
  houseArea.value = market.value === 'houses' ? 'all' : ''
  resetMapSelection()
  filters.value = shopFinder.value ? readShopFinder({}, Date.now()).filters : defaults()
  clearEvent()
  focus.value = undefined
}
watch([market, accountId, isAuthenticated], () => {
  resetSelection()
  resetFacets()
  cancelAlerts()
  filtersOpen.value = false
  clear()
  resetFeed()
}, { flush: 'sync' })
watch(page, () => window.scrollTo(0, 0))
function updateViewport(next: Bounds) {
  if (!cityMap.value) return
  // A data refresh redraws markers without changing the visible area.
  if (bounds.value?.every((value, i) => value === next[i])) return
  const boundsBefore = bounds.value
  bounds.value = next
  if (!boundsBefore || !split.value || neighborhood.value) return
  const [west, south, east, north] = next
  const outside = (lng: number, lat: number) => lng < west || lng > east || lat < south || lat > north
  const pin = current.value && mapOffer(current.value)
  if (pin && outside(pin.lng, pin.lat)) selected.value = ''
  if (picked.value && outside(...picked.value.center)) picked.value = undefined
}

function resetMapSelection() {
  picked.value = undefined
  hover.value = ''
}

function revealResults() {
  listScroll = 0
  selected.value = ''
  hover.value = ''
  mode.value = 'split'
  resultsPane.value?.scrollTo(0, 0)
}
function pickMarker(pick: MapPick) {
  picked.value = pick
  focus.value = undefined
  revealResults()
}
function chooseNeighborhood(name: string) {
  focus.value = undefined
  resetMapSelection()
  filters.value.district = name
  if (name) revealResults()
}
function browseUnpinnedArea(name: string) {
  clearEvent()
  inventory.value = true
  focus.value = undefined
  resetMapSelection()
  filters.value.district = name
  filters.value.location = 'none'
  mode.value = 'split'
  mapView.value = undefined
  void navigate('inventory')
}
function openSplitView() {
  mapView.value = undefined
  mode.value = 'split'
  showInventory()
}

function activity(type = '', onlyWatched = false) {
  clearEvent()
  kind.value = type
  watched.value = onlyWatched
  void navigate('activity')
}
function showInventory() {
  clearEvent()
  inventory.value = true
  focus.value = undefined
  void navigate('inventory')
}
function applySavedSearch(next: ReturnType<typeof defaults>) {
  clear()
  filtersOpen.value = false
  if (houses.value) {
    houseArea.value = next.district || 'all'
    filters.value = { ...next, type: '', district: '', polygon: [] }
  } else filters.value = businessSelector ? { ...next, type: commercialKind(next.type) } : next
  selected.value = ''
  showInventory()
}
function searchShops(next: ReturnType<typeof defaults>) {
  const query = Object.fromEntries(marketFilters(next))
  const target = { name: 'shop-finder', query }
  if (router.resolve(target).fullPath === route.fullPath) void refresh()
  else void router.push(target)
}
function showChangedListings() {
  inventory.value = false
  void navigate('inventory')
}
function revealHouseMap() {
  const panel = listings.value
  if (!panel) return
  const rect = panel.getBoundingClientRect()
  if (rect.top < 0 || rect.top > window.innerHeight / 2)
    panel.scrollIntoView({ block: 'start' })
}
function locate(o: AddressOffer) {
  if (houses.value) {
    const location = houseLocation(o)
    if (!location) return
    if (!canShowMap.value) {
      const query = queryFor('inventory')
      if (page.value === 'activity' || eventId.value || o.lifecycle !== 'active') query.show = 'changes'
      void router.push({ path: '/monitor/inventory', query: { ...query, mode: 'split', offer: key(o) } })
      return
    }
    mode.value = 'split'
    selected.value = key(o)
    mapView.value = { center: location.center, zoom: location.kind === 'pin' ? 15 : 12 }
    void nextTick(revealHouseMap)
    return
  }
  selected.value = ''
  const pin = mapOffer(o)
  if (!canShowMap.value) {
    if (pin) {
      mapView.value = { center: [pin.lng, pin.lat], zoom: Math.max(mapView.value?.zoom ?? 0, 15) }
      picked.value = { center: [pin.lng, pin.lat], ids: new Set([key(o)]) }
      focus.value = { ...o }
      mode.value = 'split'
      void navigate('inventory')
    }
    return
  }
  if (!matches(o, filters.value)) clear()
  inventory.value = o.lifecycle === 'active'
  if (!inventory.value && !flags.value.has(key(o))) {
    clearEvent()
    period.value = 'all'
  }
  mode.value = 'split'
  resetMapSelection()
  if (pin) picked.value = { center: [pin.lng, pin.lat], ids: new Set([key(o)]) }
  focus.value = { ...o }
}
const offer = (e: Event) => byKey.value.get(key(e))!
const similar = computed(() => matchListings(offers.value))
const active = computed(() => offers.value.filter((o) => matches(o, filters.value)))
const reviewed = computed(() => new Set(prefs.value.reviewed))
const isWatched = (o: AddressOffer) =>
  prefs.value.stars.includes(key(o)) || prefs.value.searches.some((s) => matchesSearch(o, s))
const saved = computed(() =>
  cards.value.filter((o) => o.lifecycle !== 'historical' && isWatched(o) && matches(o, filters.value)),
)
const events = computed(() =>
  (data.value?.events ?? []).filter(
    (e) =>
      offer(e) &&
      matches(offer(e), filters.value),
  ),
)
const notifications = computed(() => (prefs.value.pending ?? []).filter((id) => !reviewed.value.has(id)))
function openAlerts() {
  clear()
  period.value = 'all'
  watched.value = true
  unread.value = true
  void navigate('activity')
  prefs.value.pending = []
}
const updates = computed(() => businessSelector ? notifications.value :
  events.value.filter((e) => isWatched(offer(e)) && !reviewed.value.has(e.id)))
const filtered = computed(() =>
  events.value.filter(
    (e) =>
      (!kind.value || eventType(e) === kind.value) &&
      (!unread.value || !reviewed.value.has(e.id)) &&
      (!watched.value || isWatched(offer(e))) &&
      (!percent.value || Math.abs(movement(e) ?? 0) >= Number(percent.value)),
  ),
)
const flags = computed(() => {
  const map = new Map<string, string>()
  for (const e of filtered.value) if (!map.has(key(e))) map.set(key(e), eventType(e))
  return map
})
const changed = computed(() => [...flags.value.keys()].map((id) => byKey.value.get(id)!))
const list = computed(() =>
  page.value === 'watchlist' ? saved.value : inventory.value ? active.value : changed.value,
)
const mapped = (rows: AddressOffer[]) => rows.filter(mapOffer).length
const activeAreas = computed(() => marketAreas(active.value, boundaryNames))
const changedAreas = computed(() => marketAreas(changed.value, boundaryNames))
const results = computed(() => {
  if (split.value && houses.value && picked.value) {
    const ids = picked.value.ids
    return [...list.value].sort((a, b) => Number(ids.has(key(b))) - Number(ids.has(key(a))))
  }
  if (!cityMap.value) return list.value
  if (neighborhood.value) return districtResults(list.value, picked.value)
  return bounds.value ? mapResults(list.value, bounds.value, picked.value) : list.value
})
const inPanel = computed(() => split.value && !!resultsPane.value)
watch([bounds, picked, neighborhood, houseArea], () => {
  if (split.value && !selected.value) resultsPane.value?.scrollTo(0, 0)
})
watch([filters, inventory, kind, period, houseArea], () => {
  if (split.value) {
    resetMapSelection()
    selected.value = ''
  }
}, { deep: true, flush: 'sync' })
watch(mode, () => {
  selected.value = ''
  if (mode.value !== 'split') resetMapSelection()
}, { flush: 'sync' })
let listScroll = 0
watch(selected, (id, previous) => {
  if (id && !previous) listScroll = resultsPane.value?.scrollTop ?? 0
})
watch(selected, id => {
  if (!split.value || !resultsPane.value) return
  hover.value = ''
  resultsPane.value.scrollTo(0, id ? 0 : listScroll)
  if (id && houses.value) revealHouseMap()
}, { flush: 'post' })
function coverage(rows: AddressOffer[], areas: Map<string, AddressOffer[]>) {
  const pins = mapped(rows)
  const grouped = [...areas.values()].reduce((sum, group) => sum + group.length, 0)
  return pins + tr(' pins · ') + grouped + tr(' area only · ') + (rows.length - pins - grouped) + tr(' unmatched')
}
const activeCoverage = computed(() => coverage(active.value, activeAreas.value))
const changedCoverage = computed(() => coverage(changed.value, changedAreas.value))
const summary = computed(() => loadedView.value === 'summary' && data.value ? marketSummary(data.value) : undefined)
const countFormat = computed(() => new Intl.NumberFormat(regionalLocale.value))
const formatCount = (value: number | null | undefined) => value == null ? '—' : countFormat.value.format(value)
const houseCount = computed(() => overviewAreas.value
  ?.filter(area => houseArea.value === 'all' || area.neighborhood === houseArea.value)
  .reduce((total, area) => total + area.count, 0))
const eventPage = computed(() => loadedView.value === 'summary' || loadedView.value === 'activity')
const visible = computed(() => {
  if (!eventPage.value) return []
  return page.value === 'overview' ? events.value : filtered.value
})
const noScans = computed(() => eventPage.value && data.value?.covered === false)
const baselineOnly = computed(() => eventPage.value && data.value?.baseline_only === true)
function scanProgress(source: Portal) {
  const progress = data.value?.scan_progress?.[source]
  if (!progress) return tr('Running')
  const { phase, done, expected } = progress
  if (phase === 'waiting') return `${tr('Recovery scheduled after')} ${done} ${tr('min')}`
  if (phase === 'recovering') return tr('Recovering')
  if (phase === 'retrying') return `${tr('Retrying request')} (${done}/${expected})`
  return `${done}/${expected} ${phase}`
}
const health = computed(() =>
  portals.value.map((source) => {
    const clock = data.value?.clocks[source],
      status = data.value?.scan_status[source]
    const stale = portalOverdue(clock, sale.value, now.value, source, houses.value)
    return {
      source,
      clock,
      updating: status === 'running' && !!clock && !stale,
      state:
        status === 'failed'
          ? tr('Failed')
          : status === 'running'
            ? scanProgress(source)
            : !clock
              ? tr('No scan')
              : stale
                ? tr('Stale')
                : 'Complete',
    }
  }),
)
function reviewAll() {
  prefs.value.reviewed = [...new Set([...prefs.value.reviewed, ...filtered.value.map((e) => e.id)])]
}
function openWatchlist() {
  clear()
  filtersOpen.value = false
  void navigate('watchlist')
}
const analyticsName = ref('')
function saveAnalytics() {
  const name = analyticsName.value.trim()
  if (!name || invalidDates.value) return
  const query = queryFor('analytics', true)
  const other = (prefs.value.analytics ?? []).filter(item => item.name !== name)
  prefs.value.analytics = [{ name, query, compare: compare.value }, ...other].slice(0, 20)
  analyticsName.value = ''
}
function day(d: string, type = '') {
  start.value = d
  end.value = d
  period.value = 'custom'
  activity(type)
}
const selectedHealth = computed(() => health.value.filter(h => !filters.value.source || h.source === filters.value.source))
const delayed = computed(() => selectedHealth.value.filter(h => h.state !== 'Complete'))
const latestDay = computed(() => selectedHealth.value
  .flatMap(h => h.clock && Number.isFinite(Date.parse(h.clock)) ? [localDay(Date.parse(h.clock))] : []).sort().at(-1))
function latestPeriod() {
  if (!latestDay.value) return
  end.value = latestDay.value
  start.value = shiftDay(end.value, -29)
  period.value = 'custom'
}
function analyticsActivity(type: string, settlement?: string) {
  if (houses.value && settlement) houseArea.value = settlement
  if (analyticsRange.value && Number(period.value) > 1) {
    start.value = analyticsRange.value.start
    end.value = analyticsRange.value.end
    period.value = 'custom'
  }
  activity(type)
}
function district(d: string) {
  if (houses.value) houseArea.value = d || 'all'
  else filters.value.district = d
  showInventory()
}
// Build links from live state so navigation and opening a tab in a new window agree.
function queryFor(section: string, navigating = false) {
  return monitorQuery({
    market: market.value, houseArea: houseArea.value, filters: filters.value,
    period: period.value, start: start.value, end: end.value,
    kind: kind.value, percent: percent.value, watched: watched.value, unread: unread.value,
    inventory: inventory.value, mode: mode.value, camera: mapView.value,
    picked: picked.value, neighborhood: '',
    selected: navigating ? '' : selected.value, event: eventId.value,
  }, section)
}
type MarketOption = PropertyMarket | 'business'
function chooseMarket(next: MarketOption) {
  if (next === 'business') {
    window.location.assign(businessMapHref.value)
    return
  }
  if (businessSelector && next === 'houses') return
  const destination = marketDestination(next, page.value, {
    period: period.value, start: start.value, end: end.value,
    inventory: inventory.value, kind: kind.value, percent: percent.value, mode: mode.value,
  })
  if (businessSelector) destination.path = businessPath(page.value)
  void router.push(destination)
}
function url(section: string, navTab = false) {
  const query = queryFor(section, true)
  if (navTab && section === 'analytics' && page.value !== 'analytics' && period.value === '1') delete query.period
  if (navTab && page.value === 'analytics' && section === 'activity') {
    delete query.period
    delete query.start
    delete query.end
  }
  if (navTab && section === 'inventory' && page.value !== section) {
    delete query.show
    delete query.kind
    delete query.watched
    delete query.unread
    delete query.percent
  }
  if (businessSelector) return { path: businessPath(section), query }
  return { path: section === 'overview' ? '/monitor' : '/monitor/' + section, query }
}
let navigating = false
async function navigate(section: string) {
  navigating = true
  try { await router.push(url(section)) }
  finally { navigating = false }
}

const inMonitor = () => shopFinder.value || (businessSelector
  ? ['business-listings','business-activity','business-sites'].includes(String(route.name))
  : route.path.startsWith('/monitor'))
const sharedQuery = computed(() => {
  const query = queryFor(page.value)
  if (shopFinder.value) delete query.market
  return query
})
watch(() => route.fullPath, (_, before) => {
  if (!inMonitor()) return
  if (before?.split('?')[0] === route.path && router.resolve({ path: route.path, query: sharedQuery.value }).fullPath === route.fullPath) return
  const state = shopFinder.value ? readShopFinder(route.query, Date.now())
    : businessSelector ? readBusinessMarket(route.query, Date.now(), page.value)
    : readMonitor(route.query, Date.now(), page.value)
  market.value = state.market
  houseArea.value = state.houseArea
  filters.value = state.filters
  period.value = page.value === 'analytics' && !route.query.period ? '30' : state.period
  start.value = state.start
  end.value = state.end
  if (state.period === 'custom') {
    start.value = typeof route.query.start === 'string' ? route.query.start : ''
    end.value = typeof route.query.end === 'string' ? route.query.end : ''
  }
  inventory.value = state.inventory
  kind.value = state.kind
  percent.value = state.percent
  watched.value = state.watched
  unread.value = state.unread
  mode.value = canShowMap.value ? state.mode : 'list'
  if (canShowMap.value) {
    mapView.value = state.camera
    picked.value = state.picked
    if (!houses.value && !filters.value.district && state.neighborhood) filters.value.district = state.neighborhood
  }
  selected.value = state.selected
  eventId.value = state.event
}, { immediate: true })

// Hydrate direct sales links before requesting options. Analytics already
// supplies the matching categories and districts. Load all options on open.
watch([split, market, accountId, isAuthenticated], ([visible]) => {
  if (visible || houses.value) void loadFacets()
}, { immediate: true })

watch(sharedQuery, query => {
  if (navigating || (!inMonitor())) return
  const target = { path: route.path, query }
  if (router.resolve(target).fullPath === route.fullPath) return
  // Closing a shop ad should consume its history entry. A directly opened
  // listing has no results page behind it, so close it in place instead.
  if (shopFinder.value && query.offer && !route.query.offer)
    void router.push({ ...target, state: { fromShopResults: true } })
  else if (shopFinder.value && route.query.offer && !query.offer && router.options.history.state.fromShopResults)
    router.back()
  else if (!shopFinder.value && query.offer && query.offer !== route.query.offer) void router.push(target)
  else void router.replace(target)
}, { flush: 'post', immediate: shopFinder.value || businessSelector })

const businessMapHref = computed(() => {
  const f = filters.value
  const type = commercialKind(f.type)
  const carry = businessSelector || !!type
  return router.resolve({ path: '/business', query: {
    panel: 'listings', market: carry && sale.value && !houses.value ? 'sale' : 'rent',
    ...(carry && { type: type || undefined, district: f.district || undefined,
      source: f.source || undefined, min: f.min || undefined, max_area: f.max_area || undefined, max: f.max || undefined }),
  }}).href
})
const portalOptions = computed(() => [{ value: '', label: 'All portals' }, ...portals.value.map(value => ({ value, label: portalName(value) }))])
const typeOptions = computed(() => businessSelector
  ? ['', ...commercialKinds(types.value, filters.value.type)].map(value => ({ value, label: commercialLabel(value) }))
  : [{ value: '', label: 'All property types' }, ...types.value.map(value => ({ value, label: typeLabel(value) }))])
const marketOptions = computed<{value: MarketOption; label: string}[]>(() => businessSelector
  ? [
      { value: 'rent', label: tr('For rent') },
      { value: 'sale', label: tr('For sale') },
    ]
  : [
      { value: 'sale', label: tr('Properties for sale') },
      { value: 'rent', label: tr('Rentals') },
      { value: 'houses', label: tr('Houses around Sofia') },
      { value: 'business', label: tr('Business mode') },
    ])
const changeOptions = [{ value: '', label: 'All changes' }, ...Object.entries(labels).map(([value, label]) => ({ value, label }))]
</script>
<template>
  <div class="monitor" :class="{ 'shop-finder': shopFinder, 'business-mode': businessSelector }">
    <header>
      <RouterLink class="brand" :to="businessSelector ? '/business' : '/monitor'" :aria-label="businessSelector ? tr('Business map') : $t('workspace.overviewLink')">
        <AppLogo /><span>Lonctus</span>
        <strong v-if="businessSelector">{{ tr('Business') }}</strong>
      </RouterLink>
      <nav :aria-label="businessSelector ? tr('Business mode') : tr('Property monitor')">
        <a v-if="businessSelector" :href="businessMapHref">{{ tr('Map') }}</a>
        <RouterLink
          v-for="id in tabs"
          :key="id"
          :to="url(id, true)"
          :class="{ chosen: !shopFinder && page === id }"
          :aria-current="!shopFinder && page === id ? 'page' : undefined"
          >{{ sectionTitle(id) }}<sup v-if="id === 'watchlist' && updates.length">{{ updates.length }}</sup></RouterLink
        >
        <RouterLink v-if="businessSelector" class="shops-link" :class="{ chosen: shopFinder }" to="/business/shops">{{ tr('Find a shop') }}</RouterLink>
        <a v-if="businessSelector && !localInspector" href="/property-history/">{{ tr('Shop price history') }}</a>
        <a v-if="localInspector && !businessSelector" href="http://127.0.0.1:8891/" target="_blank" rel="noopener">{{ tr('Inspector ↗') }}</a>
      </nav>
      <div class="header-actions">
        <a v-if="businessSelector" href="/monitor" class="full-map-link exit-mode" :aria-label="tr('Exit business mode')">
          <span class="material-symbols-outlined" aria-hidden="true">logout</span>
          <span>{{ tr('Exit') }}</span>
        </a>
        <a v-else class="full-map-link enter-business" :href="businessMapHref" :aria-label="tr('Business mode')">
          <span class="material-symbols-outlined" aria-hidden="true">storefront</span>
          <span>{{ tr('Business') }}</span>
        </a>
        <RouterLink v-if="!businessSelector" class="full-map-link property-map" :to="{ name: 'map' }" :aria-label="$t('workspace.fullMap')">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
            <path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5" />
          </svg>
          <span class="map-link-text">{{ $t('workspace.fullMap') }}</span>
        </RouterLink>
        <LanguageSwitcher />
      </div>
    </header>
    <main>
      <template v-if="shopFinder">
        <div class="heading">
          <div>
            <small>{{ tr('Shops for rent in Sofia') }}</small>
            <h1>{{ tr('Find a shop') }}</h1>
          </div>
          <a :href="businessMapHref">{{ tr('Business map') }} →</a>
        </div>
        <ShopSearch :key="JSON.stringify([accountId, filters.min, filters.max_area, filters.max, filters.district])"
          v-model:plan="shopPlan" :filters="filters" :districts="districts" @facets="loadFacets" @apply="searchShops" />
      </template>
      <div v-else class="heading">
        <div>
          <small>{{ businessSelector ? tr('Commercial properties') : houseArea ? tr('Sofia Oblast') : tr('SOFIA') }} / {{ sale ? tr('SALES') : tr('RENTALS') }}</small>
          <h1>{{ sectionTitle(page) }}</h1>
        </div>
        <div class="tools">
          <AppSelect :model-value="market as MarketOption" @update:model-value="chooseMarket" :aria-label="tr('Market')"
            :options="marketOptions" />
          <AppSelect v-model="period" :aria-label="tr('Activity period')"
            :options="[
              { value: '1', label: tr('Last 24 hours') },
              { value: 'today', label: tr('Today') },
              { value: '7', label: tr('Last 7 days') },
              { value: '30', label: tr('Last 30 days') },
              { value: '90', label: tr('Last 90 days') },
              { value: '180', label: tr('Last 180 days') },
              { value: '365', label: tr('Last 365 days') },
              { value: 'all', label: tr('All scans') },
              { value: 'custom', label: tr('Custom dates') },
            ]" />
          <template v-if="period === 'custom'"
            ><input type="date" v-model="start" :max="end" :aria-label="tr('From')" /><input
              type="date"
              v-model="end"
              :min="start"
              :aria-label="tr('Through')"
          /></template>
          <button class="refresh" :aria-label="tr('Refresh')" @click="refresh" :disabled="busy">↻</button>
        </div>
      </div>
      <p v-if="storageError" role="alert">{{ tr('Browser storage unavailable. Changes may not persist.') }}</p>
      <p v-if="followUpFailed" role="alert">{{ tr('Could not access follow-ups in this browser.') }}</p>
      <SiteWorkspace v-if="businessSelector && !houses" ref="siteBook" :visible="page === 'watchlist'" :searches="prefs.searches" />
      <template v-if="businessSelector && page === 'watchlist' && !sale">
        <p v-if="siteSaveFailed" role="alert">{{ tr('Could not save your location changes in this browser.') }}</p>
        <ShopSiteList :sites="sites" @save-site="siteBook?.open(fromSavedPin($event))" :can-open="!!data" @open="selected = $event" @remove="changeSite" />
      </template>
            <ManualListings
              @save-site="siteBook?.open(fromListing($event))"
              v-if="businessSelector && page === 'watchlist' && !sale"
              :period="period"
              :now="now"
              :start="start"
              :end="end"
            />
      <FollowUpList v-if="page === 'watchlist'" :queue="queue" :today="today" :can-open="!!data"
        @open="selected = $event" @finish="finish" />
      <div v-if="page === 'overview' && dueCount" class="tools strip">
        <button @click="navigate('watchlist')">{{ tr('Due or overdue follow-ups') }} · {{ dueCount }} →</button>
      </div>
      <p v-if="invalidDates" role="alert">{{ tr('Choose valid start and end dates in chronological order.') }}</p>
      <p v-else-if="error" role="alert">
        {{ tr('Refresh failed.') }} {{ page === 'analytics' && loadedView !== 'analytics' ? tr('Analytics unavailable for these filters.') : data && loadedView ? tr('Showing the last loaded data.') : tr('Market unavailable.') }}
        <button @click="refresh()">{{ tr('Retry') }}</button>
        <button v-if="!data" @click="clear">{{ tr('Reset') }}</button>
      </p>
      <MapLoader v-else-if="!data" :label="$t('loading.listings')" />
      <MapLoader v-if="busy && data" variant="inline" :label="$t('loading.updatingListings')" />
      <template v-if="data">
        <p v-if="selected && !current" role="status">
          {{ detailsLoading ? tr('Opening listing…') : tr('This listing is unavailable.') }}
          <button @click="selected = ''">{{ tr('Dismiss') }}</button>
        </p>
        <div v-if="!shopFinder && notifications.length" role="status" class="tools strip">
          <button class="primary" @click="openAlerts">
            {{ prefs.alerts === 'daily' ? tr('Daily summary') : tr('Watchlist') }} · {{ notifications.length }} {{ tr('new changes · Review unread →') }}
          </button>
          <button @click="prefs.pending = []">{{ tr('Dismiss') }}</button>
        </div>
        <div v-if="noScans || baselineOnly" role="status" class="warning tools">
          <span>{{ noScans ? tr('No completed scans for this period and portal selection. Change counts have no coverage.') :
            tr('Only initial scans in this period. Change counts may be incomplete.') }}</span>
          <button v-if="noScans && latestDay" @click="latestPeriod">{{ tr('Use 30 days ending at latest scan') }}</button>
        </div>
        <details v-if="delayed.length" class="warning">
          <summary>
            {{ delayed.some(h => !h.updating) ? tr('Partial coverage') : tr('Updating') }} ·
            {{ delayed.length }} {{ tr('of') }} {{ selectedHealth.length }} {{ tr('portals delayed or updating') }}
          </summary>
          <p v-for="h in selectedHealth" :key="h.source">{{ portalName(h.source) }} · {{ tr(h.state) }}
            <span v-if="h.clock"> {{ tr('· Last success') }} {{ sofiaDate(h.clock) }} {{ tr('Sofia') }}</span>
          </p>
          <button v-if="page === 'analytics' && latestDay" @click="latestPeriod">{{ tr('Use 30 days ending at latest scan') }}</button>
        </details>
      </template>
      <div v-if="!shopFinder && (data || houses)" class="tools filters">
        <template v-if="houses">
          <AppSelect v-model="houseArea" :aria-label="tr('Settlement')"
            :options="[
              { value: 'all', label: tr('All settlements') },
              ...(settlements ?? []).map(a => ({ value: a.neighborhood, label: a.neighborhood + ' (' + a.count + ')' })),
            ]" />
          <small v-if="settlementsFailed" role="status">
            {{ tr('Settlements unavailable.') }} <button @click="loadFacets">{{ tr('Retry') }}</button>
          </small>
        </template>
        <template v-if="data">
          <button :aria-expanded="filtersOpen" aria-controls="property-filters" @click="filtersOpen = !filtersOpen">
            {{ tr('Filters') }} {{ filtersOpen ? '−' : '+' }}
          </button>
          <button @click="clear">{{ tr('Reset') }}</button>
          <template v-if="showCommercialTypes">
            <button v-for="item in commercialTypes" :key="item.type" class="quick-type"
              :aria-pressed="filters.type === item.type" @click="filters.type = filters.type === item.type ? '' : item.type">
              {{ tr(item.label) }}
            </button>
          </template>
          <button v-for="chip in propertyChips" :key="chip.key" class="filter-chip"
            :aria-label="tr('Remove ') + chip.label" @click="filters[chip.key] = ''">
            {{ chip.label }} ×
          </button>
          <button v-if="filters.polygon?.length" class="filter-chip" :aria-label="tr('Clear area')"
            @click="filters.polygon = []">{{ tr('Drawn area ×') }}</button>
          <div v-show="filtersOpen" id="property-filters" class="tools">
            <AppSelect v-model="filters.source" :aria-label="tr('Source')"
              :options="portalOptions" />
            <AppSelect v-if="!houses" v-model="filters.type" :aria-label="tr('Property type')" @open="loadFacets"
              :options="typeOptions" />
            <DistrictSelect v-if="!houses" v-model="filters.district" :names="districts" @open="loadFacets" />
            <AppSelect v-model="filters.location" :aria-label="tr('Location')"
              :options="[
                { value: '', label: 'All locations' },
                { value: 'mapped', label: tr('Mapped') },
                { value: 'none', label: tr('No pin') },
              ]" />
            <input v-model="filters.min_price" type="number" min="0" :placeholder="tr('Min €')" :aria-label="tr('Minimum price')" />
            <input
              v-model="filters.max"
              type="number"
              min="0"
              :placeholder="tr('Max €')"
              :aria-label="tr('Maximum price')"
            />
            <input
              v-model="filters.min"
              type="number"
              min="0"
              :placeholder="tr('Min m²')"
              :aria-label="tr('Minimum area')"
            />
            <input v-model="filters.max_area" type="number" min="0" :placeholder="tr('Max m²')" :aria-label="tr('Maximum area')" />
            <input v-model="filters.min_rate" type="number" min="0" :placeholder="tr('Min €/m²')" :aria-label="tr('Minimum price per square metre')" />
            <input
              v-model="filters.rate"
              type="number"
              min="0"
              :placeholder="tr('Max €/m²')"
              :aria-label="tr('Maximum price per square metre')"
            />
            <AppSelect v-model="filters.vat" :aria-label="tr('VAT terms')"
              :options="[
                { value: '', label: 'All VAT terms' },
                { value: 'included', label: tr('VAT included') },
                { value: 'excluded', label: tr('VAT excluded') },
                { value: 'unknown', label: tr('VAT unknown') },
              ]" />
            <SaveBrief :key="accountId + '/' + market" :filters="searchFilters" :districts="districts" :searches="prefs.searches" :oblast="houses"
              :storage-error="storageError" @save="prefs.searches.unshift($event)" @facets="loadFacets" @watchlist="openWatchlist" />
          </div>
        </template>
      </div>
      <template v-if="data">
        <details v-if="page === 'analytics'" class="analytics-saved">
          <summary>{{ tr('Saved analytics views (') }}{{ prefs.analytics?.length ?? 0 }})</summary>
          <div class="tools">
            <input v-model="analyticsName" :placeholder="tr('View name')" :aria-label="tr('Analytics view name')" maxlength="60" />
            <button :disabled="!analyticsName.trim() || invalidDates" @click="saveAnalytics">{{ tr('Save this view') }}</button>
            <small>{{ tr('Stores up to 20 views with filters, period and comparison on this device. Reuse a name to replace it.') }}</small>
          </div>
          <div class="tools" v-for="(item, index) in prefs.analytics" :key="item.name">
            <RouterLink :to="{ path: '/monitor/analytics', query: item.query }" @click="compare = item.compare">
              {{ item.name }}
            </RouterLink>
            <button :aria-label="tr('Remove view ') + item.name" @click="prefs.analytics?.splice(index, 1)">×</button>
          </div>
        </details>
        <NeighborhoodPrices v-if="!businessSelector && sale && filters.district && !split" :district="filters.district" :kind="filters.type" :version="data.version" />
        <div v-if="page === 'overview' && summary" class="metrics">
          <button @click="showInventory">
            <span>{{ tr('Latest inventory') }}</span>
            <strong>{{ formatCount(summary.active) }}</strong>
            <small>{{ formatCount(summary.unplaced) }} {{ tr('without saved coordinates') }}</small>
          </button>
          <button
            v-for="metric in summary.metrics"
            :disabled="metric.count == null"
            :key="metric.id"
            @click="activity(metric.id)"
            :data-kind="metric.id"
          >
            <span>{{ tr(metric.name) }}</span
            ><strong>{{ formatCount(metric.count) }}</strong>
            <small>{{ metric.count != null ? tr('View events →') : noScans ? tr('No completed scan') :
              baselineOnly ? tr('Initial scan only') : tr('Count unavailable') }}</small>
          </button>
        </div>
        <!-- Keep the percentage input focused while the event list refreshes. -->
        <div v-if="page === 'activity' || (page === 'overview' && eventPage)" :class="{ columns: page === 'overview' }">
          <section>
            <div class="heading">
              <h2 v-if="eventPage">
                {{ page === 'overview' ? tr('Latest activity') : filtered.length + tr(' loaded events') }}
                <small v-if="!noScans && !baselineOnly">· {{ filtered.filter((e) => !reviewed.has(e.id)).length }} {{ tr('unread') }}</small>
              </h2>
              <h2 v-else>{{ tr('Activity') }}</h2>
              <button v-if="page === 'overview'" @click="activity()">{{ tr('All activity →') }}</button>
              <div v-else class="tools">
                <button @click="showChangedListings">{{ tr('View listings') }}</button>
                <button :disabled="!eventPage" @click="reviewAll">{{ tr('Mark results reviewed') }}</button>
              </div>
            </div>
            <div v-if="page === 'activity'" class="tools">
              <AppSelect v-model="kind" :aria-label="tr('Change type')"
                :options="changeOptions" />
              <input
                v-model="percent"
                type="number"
                min="0"
                :placeholder="tr('Min change %')"
                :aria-label="tr('Minimum percentage change')"
              />
              <label><input v-model="unread" type="checkbox" /> {{ tr('Unread only') }}</label>
              <label><input v-model="watched" type="checkbox" /> {{ tr('Watched only') }}</label>
            </div>
            <div v-for="e in visible" :key="e.id" class="row" :class="{ seen: reviewed.has(e.id) }">
              <button class="event" @click="openEvent(e)">
                <span
                  ><b class="tag" :data-kind="eventType(e)">{{ tr(labels[eventType(e)]) }}</b
                  ><small>{{ sofiaDate(e.at) }}</small></span
                >
                <span
                  ><OfferPhoto :offer="offer(e)" :sale="sale" :oblast="houses" thumbnail />
                  <b>{{ typeLabel(category(offer(e))) }} · {{ offer(e).neighborhood || tr(houses ? 'Sofia Oblast' : 'Sofia') }}</b>
                  <small
                    >{{ portalName(e.source) }}
                    {{ mapOffer(offer(e)) ? '' : tr('· No pin') }}</small
                  >
                  <TimeOnMarket :offer="offer(e)" />
                  <small v-if="e.kind === 'terms_changed'">{{
                    changes(e).join(' · ') || tr('Listing refreshed')
                  }}</small>
                </span>
                <span class="money">
                  <small v-if="e.kind === 'price_changed'">{{ snapshotPrice(e.before, sale, '—') }} →</small>
                  {{ snapshotPrice(e.after || e.before, sale) }}
                  <small v-if="changeLabel(e)">{{ changeLabel(e) }}</small>
                </span>
              </button>
              <button
                class="icon"
                :aria-label="reviewed.has(e.id) ? tr('Mark unread') : tr('Mark reviewed')"
                :title="reviewed.has(e.id) ? tr('Mark unread') : tr('Mark reviewed')"
                @click="toggle(prefs.reviewed, e.id)"
              >
                {{ reviewed.has(e.id) ? '✓' : '●' }}
              </button>
            </div>
            <p v-if="!visible.length && (noScans || baselineOnly)" class="empty">
              <button @click="showInventory">{{ tr('Browse latest inventory →') }}</button>
            </p>
            <p v-else-if="eventPage && !visible.length" class="empty">
              {{ tr('No matching events in the available scans. Try a longer period or reset filters.') }}
            </p>
            <button v-if="page === 'activity' && pageCursor" :disabled="busy" @click="more">
              {{ tr('Show more') }}
            </button>
            <p class="foot">
              {{ tr('Sofia time · First seen is the first observation. Withdrawal does not confirm a transaction.') }}
            </p>
          </section>
          <aside v-if="page === 'overview'">
            <section v-if="!houses">
              <div class="heading">
                <h2>{{ sale ? tr('Active listings') : tr('Active listings by neighborhood') }}</h2>
                <button v-if="!regionalSales" @click="openSplitView">{{ tr('Open split view →') }}</button>
              </div>
              <label v-if="sale" class="overview-region">{{ tr('Region') }}
                <AppSelect v-model="regionalSales" :aria-label="tr('Sales region')"
                  :options="[
                    { value: false, label: tr('Sofia city') },
                    { value: true, label: tr('Sofia Oblast') },
                  ]" />
              </label>
              <RegionalSales v-if="regionalSales && sale" :key="accountId" />
              <details v-else :key="String(sale)" @toggle="requestedAreas = ($event.currentTarget as HTMLDetailsElement).open">
                <summary>{{ tr('Show neighborhood counts') }}</summary>
                <p v-if="areasFailed">{{ tr('Neighborhood counts unavailable. Close and reopen to retry.') }}</p>
                <MapLoader v-else-if="requestedAreas && !overviewAreas"
                  variant="inline" :label="$t('loading.neighborhoods')" />
                <div v-for="area in overviewAreas" :key="area.neighborhood" class="source">
                  <button @click="district(area.neighborhood)">{{ area.neighborhood }}</button>
                  <b>{{ area.count }}</b>
                </div>
              </details>
            </section>
            <section>
              <details>
                <summary>{{ tr('Portal scans · Last success in Sofia') }}</summary>
                <div class="source" v-for="h in health" :key="h.source">
                  <b>{{ portalName(h.source) }}</b
                  ><small>{{ h.clock ? sofiaDate(h.clock) : '—' }}</small
                  ><span :class="{ bad: !h.updating && h.state !== 'Complete' }">{{ tr(h.state) }}</span>
                </div>
              </details>
            </section>
            <button class="primary" @click="activity('', true)">
              <template v-if="businessSelector">{{ tr('View watched activity') }} →</template>
              <template v-else>{{ tr('Watchlist ·') }} {{ updates.length }} {{ tr('unread changes →') }}</template>
            </button>
          </aside>
        </div>
        <MarketStats
          v-if="page === 'analytics' && (loadedView === 'analytics' || (data.coverage && !error && !invalidDates))"
          :inert="loadedView !== 'analytics'"
          :aria-busy="loadedView !== 'analytics'"
          :market="data"
          :sale="sale"
          :oblast="houses"
          :range="analyticsRange"
          :previous="priorMarket"
          :prior-range="priorRange"
          :history-query="historyQuery"
          :prior-history-query="priorHistoryQuery"
          :comparing="comparing"
          :comparison-failed="comparisonFailed"
          v-model:compare="compare"
          :portal-count="selectedHealth.length"
          @offer="selected = $event"
          @category="filters.type = $event"
          @activity="analyticsActivity"
          @event="day"
          @inventory="showInventory"
          @map="openSplitView"
          @area="browseUnpinnedArea"
          @day="day"
          @district="district"
        >
          <template #chart-filters>
            <div class="chart-filters" role="group" :aria-label="tr('Filters for all analytics')">
              <label>{{ tr('Price & inventory portal') }}
                <AppSelect v-model="filters.source" :aria-label="tr('Price & inventory portal')"
                  :options="portalOptions" />
              </label>
              <label v-if="!houses">{{ tr('Property type') }}
                <AppSelect v-model="filters.type" @open="loadFacets" :aria-label="tr('Property type')"
                  :options="typeOptions" />
              </label>
              <div v-if="!houses">{{ tr('Neighborhood') }}
                <DistrictSelect v-model="filters.district" :names="districts" @open="loadFacets" />
              </div>
            </div>
          </template>
        </MarketStats>
        <template v-if="page === 'watchlist' || page === 'inventory'">
          <div v-if="shopFinder" class="shop-criteria">
            <b>{{ tr('Matching shops') }}</b>
            <span>{{ filters.district || tr('All neighborhoods') }}</span>
            <span>{{ filters.min }}{{ filters.min !== filters.max_area ? '–' + filters.max_area : '' }} {{ tr('m²') }}</span>
            <span>{{ tr('Max €') }}{{ filters.max }}</span>
          </div>
          <div v-else-if="page !== 'watchlist'" class="tools strip">
            <button
              :class="{ primary: inventory }"
              @click="
                () => {
                  inventory = true
                  clearEvent()
                }
              "
            >
              {{ tr('Active now') }}
            </button>
            <button :class="{ primary: !inventory }" @click="inventory = false">{{ tr('Changes') }}</button>
            <small v-if="!inventory && (unread || watched || percent)"
              >{{ unread ? tr('Unread · ') : '' }}{{ watched ? 'Watched · ' : ''
              }}{{ percent ? tr('Minimum ') + percent + '%' : '' }}</small
            >
            <AppSelect v-if="!inventory" v-model="kind" :aria-label="tr('Map change')"
              :options="changeOptions" />
            <small v-if="loadedView && neighborhoodOverview">{{ formatCount(data.active) }} {{ tr('active offers · Select a neighborhood to view listings') }}</small>
            <small v-else-if="split && houses">
              <template v-if="!inventory">{{ tr('Showing settlements for the loaded changes.') }}</template>
              <template v-else-if="houseCount != null">
                {{ formatCount(houseCount) }}{{ tr(houseCount === 1 ? ' offer' : ' offers') }} ·
                <template v-if="houseArea === 'all' && !current">{{ tr('Select a settlement to see its houses.') }}</template>
              </template>
              {{ tr('≈ indicates an approximate area.') }}
            </small>
            <small v-else-if="loadedView && !houses">{{ inventory ? activeCoverage : changedCoverage }}</small>
            <div v-if="canShowMap" class="listing-layout" role="group" :aria-label="tr('Listing layout')">
              <button
                v-for="layout in layouts"
                :key="layout.value"
                :aria-pressed="layout.value === mode"
                @click="chooseLayout(layout.value, $event)"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path :d="layout.icon" />
                </svg>
                {{ tr(layout.label) }}
              </button>
            </div>
          </div>
          <section v-else>
            <div class="heading">
              <h2>{{ tr('Saved searches') }}</h2>
              <button @click="activity('', true)">
                <template v-if="businessSelector">{{ tr('View watched activity') }} →</template>
                <template v-else>{{ updates.length }} {{ tr('unread · View activity →') }}</template>
              </button>
            </div>
            <div class="tools">
              <label
                >{{ tr('In-app alerts') }}
                <AppSelect v-model="prefs.alerts" @change="resetAlerts" :aria-label="tr('In-app alerts')"
                  :options="[
                    { value: 'off', label: tr('Off') },
                    { value: 'live', label: tr('On each refresh') },
                    { value: 'daily', label: tr('Daily summary') },
                  ]" />
              </label>
              <small
                >{{ tr('Checked when this market is open. Daily summaries appear on the first refresh of a new Sofia day.') }}</small
              >
            </div>
            <p>{{ tr('Star offers or save a search under Filters. Stored on this browser for this market.') }}</p>
            <template v-for="(s, i) in prefs.searches" :key="[accountId, market, s.id, s.reviewedThrough].join('/')">
              <SearchBrief v-if="businessSelector && !houses" :brief="s" :sale="sale" @open="openBriefListing"
                @apply="applySavedSearch" @edit="Object.assign(s, $event)" @review="s.reviewedThrough = $event"
                @remove="prefs.searches.splice(i, 1)" />
              <div v-else class="tools">
                <button v-for="district in s.districts?.length ? s.districts : [s.filters.district]" :key="district"
                  @click="applySavedSearch({ ...s.filters, district, type: s.filters.type ? category({property_type:s.filters.type}) : '' })">
                  {{ s.name }}{{ (s.districts?.length ?? 0) > 1 ? ' · ' + district : '' }}
                </button>
                <button @click="prefs.searches.splice(i, 1)">{{ tr('Remove') }}</button>
              </div>
            </template>
          </section>
          <div ref="listings" :class="{ split }">
            <section ref="resultsPane" class="results">
              <NeighborhoodList v-if="neighborhoodOverview && loadedView === 'viewport'" v-show="!current"
                :areas="data.areas ?? []" @choose="chooseNeighborhood" />
              <div v-else-if="loadedView && !neighborhoodOverview" v-show="!inPanel || !current" :class="{ 'shop-results': shopFinder }">
                <div class="result-heading">
                  <h2 aria-live="polite">{{ results.length }} {{ tr('loaded offers') }}</h2>
                  <small v-if="cityMap && bounds && !neighborhood">{{ tr('In map view') }}</small>
                </div>
                <button v-if="split && houses && houseArea !== 'all'" class="map-choice" @click="houseArea = 'all'">
                  {{ houseArea }} ×
                </button>
                <button v-if="split && houses && picked" class="map-choice" @click="resetMapSelection">
                  {{ tr('Selected offers first ×') }}
                </button>
                <button v-if="cityMap && (neighborhood || picked)" class="map-choice" @click="neighborhood ? chooseNeighborhood('') : resetMapSelection()">
                  {{ neighborhood ? neighborhood + tr(' · All matching listings') : tr('Nearest to selection first') }} ×
                </button>
                <p v-if="!cityMap && !results.length && !busy && !pageCursor" class="empty">
                  {{ page === 'watchlist' ? tr('No matching listings') : inventory ? tr('No active listings match these filters.') :
                    noScans ? tr('No scans in this period.') : baselineOnly ? tr('Initial scan only') : tr('No matching events in the available scans. Try a longer period or reset filters.') }}
                </p>
                <p v-else-if="cityMap && neighborhood && !results.length && !busy" class="foot">{{ tr('No matches in this area with the current filters.') }}</p>
                <p v-else-if="cityMap && !neighborhood && !results.length" class="foot">
                  {{ tr('Move the map or zoom out.') }} <button @click="mode = 'list'">{{ tr('All filtered offers') }}</button>
                </p>
                <div
                  v-for="o in results"
                  :key="key(o)"
                  class="row"
                  :class="{ lit: hover === key(o) || (split && picked?.ids.has(key(o))) }"
                  @mouseenter="hover = key(o)"
                  @mouseleave="hover = ''"
                >
                  <button class="cardrow" @click="selected = key(o)">
                    <OfferPhoto :offer="o" :sale="sale" :oblast="houses" thumbnail />
                    <b>{{ typeLabel(category(o)) }} · {{ o.neighborhood || tr(houses ? 'Sofia Oblast' : 'Sofia') }}</b>
                    <small>{{ portalName(o.source) }}<template v-if="areaLabel(o)"> · {{ areaLabel(o) }}</template></small>
                    <b>{{ rentLabel(o, sale) }}</b>
                    <OfferEvidence :offer="o" :market="data" :sale="sale" :oblast="houses" :now="now" />
                    <small v-if="businessSelector && !sale && siteFor(sites, o)" class="saved-site">{{ tr('Saved shop pin') }}</small>
                    <small v-if="flags.has(key(o))">{{
                      tr(labels[flags.get(key(o)) as keyof typeof labels])
                    }}</small>
                  </button>
                  <button
                    class="icon"
                    :aria-label="tr('Watch offer')"
                    :aria-pressed="prefs.stars.includes(key(o))"
                    @click="toggle(prefs.stars, key(o))"
                  >
                    {{ prefs.stars.includes(key(o)) ? '★' : '☆' }}
                  </button>
                </div>
                <button v-if="pageCursor" :disabled="busy" @click="more">{{ tr('Show more') }}</button>
              </div>
            </section>
            <HouseMap
              v-if="split && houses"
              v-model:view="mapView"
              v-model:settlement="houseArea"
              class="bigmap"
              :offers="loadedView ? list : []"
              :areas="inventory ? overviewAreas : undefined"
              :failed="inventory && areasFailed"
              :selected="current"
              :highlight="hover"
              @retry="retryAreas"
              @pick="pickMarker"
              @select="selected = $event"
              @hover="hover = $event"
            />
            <MarketMap
              v-else-if="cityMap"
              v-model:view="mapView"
              class="bigmap"
              editable
              :polygon="filters.polygon"
              @area="filters.polygon = $event"
              :offers="list"
              :areas="neighborhoodOverview ? data.areas ?? [] : undefined"
              :districts="districts"
              :neighborhood="neighborhood"
              @update:neighborhood="chooseNeighborhood"
              @viewport="updateViewport"
              @pick="pickMarker"
              :sale="sale"
              :flags="flags"
              :highlight="hover || selected || picked?.ids.values().next().value || ''"
              :focus="focus"
              @hover="hover = $event"
            />
          </div>
          <!-- Keep the map in place when selecting a neighborhood. -->
          <NeighborhoodPrices v-if="!businessSelector && sale && filters.district && split" :district="filters.district" :kind="filters.type" :version="data.version" />
        </template>
        <Teleport v-if="current" :disabled="!inPanel" :to="resultsPane || 'body'">
          <OfferDrawer
            :inline="inPanel"
            :key="selected + '/' + data.version"
            :offer="current"
            :market="data"
            :now="now"
            :details-loading="detailsLoading"
            :selected-event="selectedEvent"
            :sale="sale"
            :oblast="houses"
            :events="selectedEvents"
            :starred="prefs.stars.includes(selected)"
            :follow-up="queue.find(item => item.id === selected)"
            :follow-up-failed="followUpFailed"
            :sites="sites"
            :site-save-failed="siteSaveFailed"
            :site-saved="!!savedOffer && savedOffer === selected"
            @change-site="changeSite"
            @save-site="siteBook?.open({ ...fromOffer($event, sale, sites), plan: shopFinder ? shopPlan : undefined })"
            @schedule="schedule"
            @finish="finish"
            :similar="similar.get(selected) ?? []"
            v-model="prefs.notes[selected]"
            @star="toggle(prefs.stars, selected)"
            @close="selected = ''"
            @select="selected = key($event)"
            @locate="locate(current)"
          />
        </Teleport>
      </template>
    </main>
  </div>
</template>
<style>
.monitor {
  --line: #433b35;
  --panel: #1b1918;
  --hover: #32251f;
  --ink: var(--color-text);
  --accent: var(--color-accent);
  background: #121112;
  min-height: 100dvh;
  color: var(--ink);
  font:
    14px/1.5 system-ui,
    sans-serif;
  color-scheme: dark;
}
.monitor * {
  box-sizing: border-box;
}
.monitor header,
.monitor nav,
.monitor .brand,
.monitor .heading,
.monitor .tools,
.monitor .row,
.monitor .source {
  display: flex;
  align-items: center;
  gap: 12px;
}
.monitor header {
  background: var(--color-bg);
  padding: 0 4vw;
  justify-content: space-between;
  color: var(--ink);
}
.monitor .brand {
  font-size: 21px;
  font-weight: 750;
  color: var(--ink);
  letter-spacing: -0.7px;
  gap: 7px;
  min-height: 44px;
  border-radius: 8px;
}
.monitor .brand img {
  width: 34px;
  height: 34px;
  object-fit: contain;
}
.monitor a {
  color: var(--accent);
  font-weight: 600;
}
.monitor header a {
  color: var(--color-muted-light);
  white-space: nowrap;
}
.monitor header a:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.monitor .header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
@media (max-width: 400px) {
  .monitor .map-link-text { display: none; }
}
.monitor header .full-map-link {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 44px;
  padding: 0 13px;
  border: 1px solid var(--line);
  border-radius: 8px;
  color: var(--ink);
  font-size: 13px;
  text-decoration: none;
}
.monitor .full-map-link:hover { background: var(--panel); }
.monitor .full-map-link svg { color: var(--accent); }
.monitor nav {
  min-width: 0;
  overflow-x: auto;
}
.monitor nav a {
  padding: 21px 9px 18px;
  border-bottom: 3px solid transparent;
}
.monitor header a:hover,
.monitor nav .chosen {
  color: var(--ink);
  border-color: var(--accent);
}
.monitor sup {
  background: var(--accent);
  color: var(--color-bg);
  padding: 1px 5px;
  border-radius: 20px;
  margin-left: 4px;
}
.monitor main {
  max-width: 1512px;
  margin: auto;
  padding: 30px 4vw 56px;
}
.monitor h1,
.monitor h2,
.monitor h3,
.monitor p {
  margin: 0;
}
.monitor h1 {
  font-size: 32px;
  letter-spacing: -1px;
  font-weight: 720;
}
.monitor h2 {
  font-size: 18px;
  letter-spacing: -0.4px;
  font-weight: 680;
}
.monitor h3 {
  font-size: 15px;
}
.monitor .heading,
.monitor .source {
  justify-content: space-between;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.monitor small,
.monitor .foot,
.monitor section p {
  color: var(--color-muted-light);
  font-size: 12px;
  font-weight: 450;
  letter-spacing: 0;
}
.monitor h1,
.monitor .foot {
  margin-top: 5px;
}
.monitor .foot {
  padding-top: 12px;
}
.monitor .heading > div > small {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 1.6px;
  color: var(--accent);
}
.monitor .tools {
  gap: 8px;
  flex-wrap: wrap;
}
.monitor header .enter-business, .monitor .brand strong {
  color: #ffba97;
  background: #31231e;
  border: 1px solid #794b39;
  border-radius: 9px;
}
.monitor header .enter-business:hover { background: #483027; }
.monitor .brand strong { font-size: 13px; letter-spacing: 0; padding: 4px 8px; }
.business-mode header { border-bottom: 1px solid #724634; }
.business-mode .heading small { color: #ffba97; }
@media (max-width: 1180px) {
  .monitor header .map-link-text { display: none; }
  .monitor header .full-map-link { padding-inline: 8px; }
}
@media (max-width: 540px) {
  .monitor header .brand span { display: none; }
  .monitor .header-actions { gap: 5px; }
  .monitor header nav { gap: 5px; }
  .monitor header .full-map-link { font-size: 12px; }
}
.monitor.shop-finder main { max-width: 1180px; }
.monitor .shop-results {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
  gap: 12px;
}
.shop-results > :is(.result-heading, .empty, button) { grid-column: 1 / -1; }
.monitor .shop-results .row {
  align-items: flex-start;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 10px;
}
.monitor .shop-results .cardrow b { font-size: 15px; }
.monitor .shop-results .cardrow b:last-of-type {
  display: block;
  margin: 8px 0 4px;
  color: var(--accent);
  font-size: 18px;
}
.monitor .shop-criteria {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.shop-criteria span {
  color: var(--color-muted-light);
  border: 1px solid var(--line);
  border-radius: 20px;
  font-size: 13px;
  padding: 4px 10px;
  overflow-wrap: anywhere;
}
.monitor button:where(:not(.maplibregl-ctrl button, .pin, .select-trigger, .lang-btn)),
.monitor input:not([type='checkbox']),
.monitor textarea {
  color: var(--ink);
  background: var(--panel);
  border: 1px solid var(--line);
  font: 550 13px/1.45 system-ui;
  border-radius: 8px;
  padding: 9px 12px;
  max-width: 100%;
}
.monitor .app-select {
  max-width: 204px;
}
.monitor input[type='number'] {
  width: 138px;
}
.monitor input {
  accent-color: var(--accent);
}
.monitor button:disabled {
  opacity: 0.55;
}
.monitor button:hover:not(:disabled) {
  border-color: var(--accent);
}
.analytics[aria-busy="true"] { opacity: 0.5; }
.chart-filters { display: flex; flex-wrap: wrap; gap: 12px; max-width: 100%; }
.chart-filters > * { display: grid; gap: 5px; font-size: 13px; min-width: 0; flex: 1 1 180px; }
.chart-filters .choices { position: absolute; inset: 100% 0 auto; z-index: 4; }
.monitor .chart-filters .app-select { width: 100%; max-width: none; }
.monitor .filters,
.monitor .strip {
  margin-bottom: 18px;
}
.monitor #property-filters {
  flex-basis: 100%;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
}
.monitor .filters .filter-chip {
  border-radius: 22px;
  font-weight: 500;
  color: var(--accent);
}
.monitor .cardrow .saved-site { color: var(--accent); }
.monitor .filters button[aria-expanded=true] { border-color: var(--accent); }
.monitor .analytics-saved { margin:-10px 0 14px; }
.monitor .analytics-saved .tools { margin:6px 0; overflow-wrap:anywhere; }
.monitor details summary {
  cursor: pointer;
  color: var(--accent);
  font-size: 13px;
  font-weight: 600;
  padding: 8px;
}
.monitor details[open] {
  flex-basis: 100%;
}
.monitor .metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 20px;
}
.monitor section,
.monitor .metrics button {
  border: 1px solid var(--line);
  background: var(--panel);
  border-radius: 14px;
  padding: 18px 20px;
  box-shadow: 0 2px 3px #0002;
  min-width: 0;
  text-align: left;
}
.monitor .quick-type[aria-pressed="true"] {
  border-color: var(--accent);
  color: var(--accent);
  background: var(--hover);
}
.monitor .metrics button {
  position: relative;
  overflow: hidden;
}
.monitor .metrics button:before {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 4px;
  background: var(--tone, var(--accent));
}
.monitor strong {
  font-size: 32px;
  display: block;
  letter-spacing: -1px;
  color: var(--tone);
}
.monitor [data-kind='new'] {
  --tone: #8fc5a1;
  --wash: #20352b;
}
.monitor [data-kind='cut'] {
  --tone: #9bc7ec;
  --wash: #213244;
}
.monitor [data-kind='withdrawn'] {
  --tone: #f7988f;
  --wash: #442523;
}
.monitor [data-kind='relisted'] {
  --tone: #c6afe5;
  --wash: #342a40;
}
.monitor [data-kind='increase'] {
  --tone: #efb875;
  --wash: #402e1e;
}
.monitor .overview-region {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 12px 0 6px;
  font-size: 14px;
}
.monitor .overview-region .app-select { flex: 1; }
.monitor .columns,
.monitor .split {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(355px, 1fr);
  gap: 18px;
  align-items: start;
}
.monitor aside {
  display: grid;
  gap: 14px;
  min-width: 0;
}
.monitor .row,
.monitor .source {
  border-top: 1px solid var(--line);
  padding: 13px 0;
  gap: 6px;
  margin: 0;
}
.monitor .row:hover,
.monitor .lit {
  background: var(--hover);
}
.monitor button.event,
.monitor button.cardrow,
.monitor button.icon {
  padding: 0;
  text-align: left;
  background: transparent;
  border: none;
  font-weight: 450;
  overflow-wrap: anywhere;
}
.monitor .event,
.monitor .cardrow {
  flex: 1;
  min-width: 0;
}
.monitor .event {
  display: grid;
  grid-template-columns: 135px minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
}
.monitor .row small {
  display: block;
  margin-top: 3px;
}
.monitor .row .money {
  text-align: right;
  font-weight: 700;
}
.monitor .row .tag {
  display: inline-block;
  background: var(--wash, var(--color-bg-elevated));
  color: var(--tone, var(--color-muted-light));
  padding: 4px 8px;
  border-radius: 6px;
  font-size: 12px;
}
.monitor button.icon {
  font-size: 17px;
  width: 32px;
  min-height: 34px;
  text-align: center;
  color: var(--accent);
}
.monitor .seen {
  opacity: 0.72;
}
.monitor .source {
  font-size: 12px;
  color: var(--accent);
}
.monitor .source b {
  color: var(--ink);
}
.monitor button.primary {
  background: var(--accent);
  color: var(--color-bg);
  border-color: var(--accent);
}
.monitor .bad,
.monitor [role='alert'],
.monitor .warning {
  color: #efb875;
}
.monitor [role='alert'],
.monitor .warning {
  padding: 10px 14px;
  background: #402e1e;
  border-radius: 10px;
  margin-bottom: 14px;
}
.monitor .empty {
  padding: 45px 10px;
  text-align: center;
}
.monitor .split {
  grid-template-columns: 340px minmax(0, 1fr);
}
.monitor .bigmap {
  height: 68dvh;
}
.monitor .result-heading { display: flex; align-items: baseline; justify-content: space-between; }
.monitor .map-choice { margin: 8px 0; color: var(--accent); }
.monitor .split .results {
  height: 68dvh;
  overflow: auto;
}
.monitor .listing-layout {
  display: flex;
  margin-inline-start: auto;
  gap: 3px;
  padding: 3px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--panel);
}
.monitor .listing-layout button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  scroll-margin-top: 12px;
  gap: 6px;
  padding: 6px 10px;
  border-color: transparent;
  border-radius: 7px;
  white-space: nowrap;
}
.monitor .listing-layout button[aria-pressed='true'] {
  background: var(--accent);
  color: var(--color-bg);
}
.monitor .strip > small { flex: 1 1 180px; }
.monitor .strip > button {
  text-transform: capitalize;
}
@media (max-width: 1000px) {
  .monitor .columns {
    grid-template-columns: 1fr;
  }
  .monitor nav {
    gap: 0;
  }
  .monitor main {
    padding: 20px;
  }
  .monitor .metrics {
    gap: 7px;
  }
  .monitor .metrics button {
    padding: 13px;
  }
}
@media (max-width: 980px) {
  .monitor header {
    flex-wrap: wrap;
    padding-top: 12px;
    gap: 0;
  }
  .monitor nav {
    order: 3;
    overflow: auto;
    width: 100%;
  }
  .monitor nav a {
    padding: 13px 3px;
    font-size: clamp(11px, 3.05vw, 14px);
    flex: 1;
    text-align: center;
  }
  .monitor main {
    padding: 15px 12px;
  }
  .monitor section {
    padding: 14px;
  }
  .monitor .metrics {
    grid-template-columns: repeat(2, 1fr);
  }
  .monitor .metrics button:first-child {
    grid-column: span 2;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    justify-content: space-between;
  }
  .monitor .event {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 6px;
  }
  .monitor .event > span:first-child {
    grid-column: span 2;
    display: flex;
    gap: 7px;
    align-items: center;
  }
  .monitor .split {
    grid-template-columns: 1fr;
  }
  .monitor .split .bigmap {
    grid-row: 1;
    height: 38dvh;
  }
  .monitor .listing-layout { flex-basis: 100%; }
  .monitor .listing-layout button { flex: 1 0 auto; padding-inline: 5px; }
  .monitor .tools > * {
    min-width: 0;
  }
  .monitor .tools :focus-visible { outline: 2px solid #ffbc98; outline-offset: 2px; }
  .monitor .tools button, .monitor button.icon { min-height: 44px; }
  .monitor button.icon { width: 44px; }
  .monitor input:not([type='checkbox']), .monitor textarea {
    min-height: 44px;
    font-size: 16px;
    padding: 8px;
  }
  .monitor main > .heading { position: relative; }
  .monitor main > .heading .tools {
    display: grid;
    width: 100%;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .monitor main > .heading button.refresh {
    position: absolute;
    top: 4px;
    right: 0;
    width: 44px;
    font-size: 20px;
    padding: 0;
  }
  .monitor main > .heading :is(.app-select, input) { width: 100%; max-width: none; }
  .monitor .filters input[type=search] { flex: 1 1 126px; }
  .monitor .filters > button { padding-inline: 8px; }
  .monitor #property-filters {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    padding: 8px;
    background: #ffffff04;
  }
  .monitor #property-filters > * { width: 100%; max-width: none; }
  .monitor #property-filters :is(button, [aria-label="Neighborhood"], [aria-label="Location"]) {
    grid-column: 1 / -1;
  }
  @media (max-width: 410px) {
    .monitor main > .heading .app-select { grid-column: 1 / -1; }
    .monitor .filters input[type=search] { flex-basis: 100%; }
    .monitor .filters > button:not(.filter-chip) { flex: 1 0 42%; }
  }
  .monitor h1 {
    font-size: 26px;
  }
}
</style>
