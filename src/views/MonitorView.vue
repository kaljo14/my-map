<script setup lang="ts">
import { mapResults, type MapPick, type Bounds } from '@/api/mapResults'
import OfferPhoto from '@/components/OfferPhoto.vue'
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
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
  fetchMarket,
  inPeriod,
  key,
  labels,
  localDay,
  matches,
  movement,
  priceMovement,
  saleRevisionMatches,
  type Market,
  type Event,
  type Snapshot,
} from '@/api/monitor'
import { fetchNeighborhoodNames } from '@/api/sofiaplan'
import { marketAreas } from '@/api/marketAreas'
import ManualListings from '@/components/monitor/ManualListings.vue'
import MarketMap from '@/components/monitor/MarketMap.vue'
import OfferDrawer from '@/components/monitor/OfferDrawer.vue'
import MarketStats from '@/components/monitor/MarketStats.vue'
import { useReview } from '@/components/monitor/useReview'

const localInspector = import.meta.env.VITE_LOCAL_GUEST === true
const pages = {
  overview: 'Overview',
  activity: 'Activity',
  map: 'Map',
  watchlist: 'Watchlist',
  analytics: 'Analytics',
}
const route = useRoute(),
  router = useRouter()
const page = computed(() => (route.params.section || 'overview') as keyof typeof pages)
const url = (s: string) => (s === 'overview' ? '/monitor' : '/monitor/' + s)
const portals = computed<Portal[]>(() => {
  const sources: Portal[] = ['address', 'bgproperties', 'home2u', 'imot']
  if (data.value?.clocks.imoti || data.value?.scan_status.imoti) sources.push('imoti')
  return sources
})
const sale = ref(false)
const { prefs, error: storageError, previous, pastIds, toggle } = useReview(sale)
const data = shallowRef<Market>()
const error = ref(false),
  busy = ref(false),
  now = ref(Date.now())
const period = ref('visit'),
  start = ref(localDay(now.value - 7 * 86400000)),
  end = ref(localDay(now.value))
const filtersOpen = ref(false)
const filters = ref(defaults()),
  kind = ref(''),
  unread = ref(false),
  watched = ref(false),
  percent = ref('')
const selected = ref(''),
  hover = ref(''),
  focus = ref<AddressOffer>(),
  mode = ref('split'),
  limit = ref(50)
const searchName = ref('')
const inventory = ref(true)
const resultsPane = ref<HTMLElement>()
const bounds = shallowRef<Bounds>()
const picked = shallowRef<MapPick>()
const neighborhood = ref('')
const split = computed(() => page.value === 'map' && mode.value === 'split')

function updateViewport(next: Bounds) {
  // A data refresh redraws markers without changing the visible area.
  if (bounds.value?.every((value, i) => value === next[i])) return
  bounds.value = next
  if (!split.value || neighborhood.value) return
  if (selected.value && !results.value.some(o => key(o) === selected.value)) selected.value = ''
  if (picked.value && !results.value.some(o => picked.value?.ids.has(key(o)))) picked.value = undefined
}

function resetMapSelection() {
  neighborhood.value = ''
  picked.value = undefined
  hover.value = ''
}

function revealResults() {
  listScroll = 0
  selected.value = ''
  hover.value = ''
  mode.value = 'split'
  if (page.value !== 'map') {
    void router.push(url('map'))
  }
  resultsPane.value?.scrollTo(0, 0)
}
function pickMarker(pick: MapPick) {
  if (page.value !== 'map') inventory.value = fallback.value
  neighborhood.value = ''
  picked.value = pick
  if (page.value !== 'map') mapView.value = { center: pick.center, zoom: mapView.value?.zoom ?? 12 }
  focus.value = undefined
  revealResults()
}
function chooseNeighborhood(name: string) {
  if (page.value !== 'map' && name) inventory.value = fallback.value
  focus.value = undefined
  resetMapSelection()
  neighborhood.value = name
  if (name) revealResults()
}
const mapView = ref<{ center: [number, number]; zoom: number }>()
function openPreviewMap() {
  inventory.value = fallback.value
  focus.value = undefined
  mode.value = 'map'
  void router.push(url('map'))
}
let request: AbortController | undefined
let timer: number
let fullRefreshAt = 0
async function refresh(checkRevision = false) {
  request?.abort()
  const controller = (request = new AbortController())
  busy.value = true
  try {
    const revision = sale.value && data.value?.revision
    if (checkRevision && revision && Date.now() - fullRefreshAt < 15 * 60_000 &&
      await saleRevisionMatches(revision, controller.signal)) {
      if (controller.signal.aborted) return
      error.value = false
      now.value = Date.now()
      if (data.value) checkAlerts(data.value)
      return
    }
    const market = await fetchMarket(sale.value, controller.signal)
    if (controller.signal.aborted) return
    data.value = market
    error.value = false
    now.value = Date.now()
    fullRefreshAt = now.value
    checkAlerts(market)
    prefs.value.last = now.value
    prefs.value.seenEvents = market.events.map((e) => e.id)
  } catch {
    if (!controller.signal.aborted) error.value = true
  } finally {
    if (!controller.signal.aborted) busy.value = false
  }
}
function resume() {
  if (!document.hidden && !busy.value) void refresh(true)
}
onMounted(() => {
  void refresh()
  timer = window.setInterval(resume, 60000)
  document.addEventListener('visibilitychange', resume)
})
onUnmounted(() => {
  request?.abort()
  clearInterval(timer)
  document.removeEventListener('visibilitychange', resume)
})
const propertyChips = computed(() => {
  const f = filters.value
  const labels = {
    source: f.source ? portalName(f.source as Portal) : '',
    type: f.type,
    district: f.district,
    location: f.location ? (f.location === 'mapped' ? 'Mapped' : 'No pin') : '',
    max: 'Max €' + f.max,
    min: 'Min ' + f.min + ' m²',
    rate: 'Max €' + f.rate + '/m²',
  }
  return (Object.keys(labels) as Array<keyof typeof labels>)
    .filter(key => f[key] !== '' && f[key] != null)
    .map(key => ({ key, label: labels[key] }))
})

function clearEvent() {
  kind.value = ''
  unread.value = false
  watched.value = false
  percent.value = ''
}
function clear() {
  resetMapSelection()
  filters.value = defaults()
  clearEvent()
  focus.value = undefined
}
watch(sale, () => {
  data.value = undefined
  selected.value = ''
  clear()
  void refresh()
})
watch(page, (p) => {
  if (p !== 'map') {
    resetMapSelection()
    bounds.value = undefined
  }
  if (p !== 'map' && p !== 'activity') clearEvent()
  selected.value = ''
  window.scrollTo(0, 0)
})
function activity(type = '', onlyWatched = false) {
  clearEvent()
  kind.value = type
  watched.value = onlyWatched
  void router.push(url('activity'))
}
function showInventory() {
  clearEvent()
  inventory.value = true
  focus.value = undefined
  void router.push(url('map'))
}
function locate(o: AddressOffer) {
  selected.value = ''
  if (!matches(o, filters.value)) clear()
  inventory.value = o.lifecycle === 'active'
  if (!inventory.value && !flags.value.has(key(o))) {
    clearEvent()
    period.value = 'all'
  }
  mode.value = 'split'
  const pin = mapOffer(o)
  resetMapSelection()
  if (pin) picked.value = { center: [pin.lng, pin.lat], ids: new Set([key(o)]) }
  focus.value = { ...o }
  void router.push(url('map'))
}
const offers = computed(() => data.value?.offers ?? [])
const cards = computed(() => [...offers.value, ...(data.value?.archive ?? [])])
const byKey = computed(() => new Map(cards.value.map((o) => [key(o), o])))
const offer = (e: Event) => byKey.value.get(key(e))!
const current = computed(() => byKey.value.get(selected.value))
const similar = computed(() => matchListings(offers.value))
const types = computed(() => [...new Set(cards.value.map(category))].sort())
const districts = computed(() =>
  [...new Set(cards.value.flatMap((o) => (o.neighborhood ? [o.neighborhood] : [])))].sort(),
)
const active = computed(() => offers.value.filter((o) => matches(o, filters.value)))
const reviewed = computed(() => new Set(prefs.value.reviewed))
const isWatched = (o: AddressOffer) =>
  prefs.value.stars.includes(key(o)) || prefs.value.searches.some((s) => matches(o, s.filters))
const saved = computed(() =>
  cards.value.filter((o) => o.lifecycle !== 'historical' && isWatched(o) && matches(o, filters.value)),
)
const events = computed(() =>
  (data.value?.events ?? []).filter(
    (e) =>
      offer(e) &&
      matches(offer(e), filters.value) &&
      (period.value === 'visit' && pastIds.value
        ? !pastIds.value.has(e.id)
        : inPeriod(e.at, period.value, now.value, previous.value, start.value, end.value)),
  ),
)
function resetAlerts() {
  prefs.value.alertBaseline = data.value?.events.map((e) => e.id) ?? []
  prefs.value.digestDate = localDay(Date.now())
  prefs.value.pending = []
}
function checkAlerts(market: Market) {
  const p = prefs.value
  if (!p.alerts || p.alerts === 'off' || (p.alerts === 'daily' && p.digestDate === localDay(now.value)))
    return
  const baseline = new Set(p.alertBaseline)
  const fresh = market.events.filter((e) => !baseline.has(e.id) && offer(e) && isWatched(offer(e)))
  p.pending = [...new Set([...(p.pending ?? []), ...fresh.map((e) => e.id)])]
  p.alertBaseline = market.events.map((e) => e.id)
  p.digestDate = localDay(now.value)
}
const notifications = computed(() => (prefs.value.pending ?? []).filter((id) => !reviewed.value.has(id)))
function openAlerts() {
  clear()
  period.value = 'all'
  activity('', true)
  unread.value = true
  prefs.value.pending = []
}
const updates = computed(() => events.value.filter((e) => isWatched(offer(e)) && !reviewed.value.has(e.id)))
const filtered = computed(() =>
  events.value.filter(
    (e) =>
      (!kind.value || eventType(e) === kind.value) &&
      (!unread.value || !reviewed.value.has(e.id)) &&
      (!watched.value || isWatched(offer(e))) &&
      (!percent.value || Math.abs(movement(e) ?? 0) >= Number(percent.value)),
  ),
)
const visible = computed(() =>
  page.value === 'overview' ? events.value.slice(0, 8) : filtered.value.slice(0, limit.value),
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
const areaNames = shallowRef<string[]>([])
const areaError = ref(false)
async function loadAreas() {
  try {
    const names = await fetchNeighborhoodNames()
    if (!Array.isArray(names) || !names.length || !names.every((n) => typeof n === 'string')) throw Error()
    areaNames.value = names
    areaError.value = false
  } catch {
    areaError.value = true
  }
}
onMounted(loadAreas)
const changedAreas = computed(() => marketAreas(changed.value, areaNames.value))
const activeAreas = computed(() => marketAreas(active.value, areaNames.value))
const areas = computed(() => inventory.value ? activeAreas.value : changedAreas.value)
const results = computed(() => {
  if (!split.value) return list.value
  if (neighborhood.value) return areas.value.get(neighborhood.value) ?? []
  return bounds.value ? mapResults(list.value, bounds.value, picked.value) : list.value
})
const inPanel = computed(() => split.value && !!resultsPane.value)
watch([bounds, picked, neighborhood], () => {
  limit.value = 50
  if (split.value && !selected.value) resultsPane.value?.scrollTo(0, 0)
})
watch([filters, inventory, kind, period], () => {
  if (page.value === 'map') {
    resetMapSelection()
    selected.value = ''
  }
}, { deep: true, flush: 'sync' })
watch(mode, () => {
  selected.value = ''
  if (mode.value !== 'split') resetMapSelection()
})
let listScroll = 0
watch(selected, (id, previous) => {
  if (id && !previous) listScroll = resultsPane.value?.scrollTop ?? 0
})
watch(selected, id => {
  if (!split.value || !resultsPane.value) return
  hover.value = ''
  resultsPane.value.scrollTo(0, id ? 0 : listScroll)
}, { flush: 'post' })
function coverage(rows: AddressOffer[], areas: Map<string, AddressOffer[]>) {
  const pins = mapped(rows)
  if (!areaNames.value.length) return pins + ' pins · ' + (rows.length - pins) + ' without pins'
  const grouped = [...areas.values()].reduce((sum, group) => sum + group.length, 0)
  return pins + ' pins · ' + grouped + ' area only · ' + (rows.length - pins - grouped) + ' unmatched'
}
const activeCoverage = computed(() => coverage(active.value, activeAreas.value))
const changedCoverage = computed(() => coverage(changed.value, changedAreas.value))
const fallback = computed(
  () =>
    !mapped(changed.value) &&
    !changedAreas.value.size &&
    (mapped(active.value) > 0 || activeAreas.value.size > 0),
)
const counts = computed(() =>
  Object.entries(labels).map(([id, name]) => ({
    id,
    name,
    count: events.value.filter((e) => eventType(e) === id).length,
  })),
)
const scans = computed(() =>
  (data.value?.scans ?? []).filter(
    (s) =>
      (!filters.value.source || filters.value.source === s.source) &&
      inPeriod(s.at, period.value, now.value, previous.value, start.value, end.value),
  ),
)
const health = computed(() =>
  portals.value.map((source) => {
    const clock = data.value?.clocks[source],
      status = data.value?.scan_status[source]
    const stale = clock && now.value - Date.parse(clock) > (sale.value ? 4 : 24) * 3600000
    return {
      source,
      clock,
      state:
        status === 'failed'
          ? 'Failed'
          : status === 'running'
            ? 'Running'
            : !clock
              ? 'No scan'
              : stale
                ? 'Stale'
                : 'Complete',
    }
  }),
)
function reviewAll() {
  prefs.value.reviewed = [...new Set([...prefs.value.reviewed, ...filtered.value.map((e) => e.id)])]
}
function save() {
  if (!searchName.value.trim()) return
  prefs.value.searches.push({ name: searchName.value.trim(), filters: { ...filters.value } })
  searchName.value = ''
}
function day(d: string) {
  start.value = d
  end.value = d
  period.value = 'custom'
  activity()
}
function district(d: string) {
  filters.value.district = d
  showInventory()
}
watch([filters, kind, unread, watched, period, page, inventory], () => (limit.value = 50), { deep: true })
const price = (v: Snapshot | null, fallback = 'On request') => {
  if (v?.price_usd != null) return rentLabel({ price_usd: Number(v.price_usd) }, sale.value)
  return v?.price_eur == null
    ? fallback
    : rentLabel({ price_eur: Number(v.price_eur), price_from: !!v.price_from }, sale.value)
}
function changeLabel(e: Event) {
  const change = priceMovement(e)
  if (!change) return ''
  const sign = change.amount > 0 ? '+' : '−'
  const symbol = change.currency === 'USD' ? '$' : '€'
  return sign + symbol + Math.abs(change.amount).toLocaleString() +
    ' · ' + sign + Math.abs(change.percent).toFixed(1) + '%'
}
</script>
<template>
  <div class="monitor">
    <header>
      <RouterLink class="brand" to="/monitor"><img src="/log.png" alt="" />Lonctus</RouterLink>
      <nav>
        <RouterLink
          v-for="(label, id) in pages"
          :key="id"
          :to="url(id)"
          :class="{ chosen: page === id }"
          :aria-current="page === id ? 'page' : undefined"
          @click="id === 'map' && page !== 'map' && (inventory = true)"
          >{{ label }}<sup v-if="id === 'watchlist' && updates.length">{{ updates.length }}</sup></RouterLink
        >
        <a v-if="localInspector" href="http://127.0.0.1:8891/" target="_blank" rel="noopener">Inspector ↗</a>
      </nav>
      <RouterLink to="/map">Map layers ↗</RouterLink>
    </header>
    <main>
      <div class="heading">
        <div>
          <small>SOFIA &nbsp; / &nbsp; {{ sale ? 'SALES' : 'RENTALS' }}</small>
          <h1>{{ pages[page] }}</h1>
        </div>
        <div class="tools">
          <select v-model="sale" aria-label="Market">
            <option :value="false">Rentals</option>
            <option :value="true">Properties for sale</option>
          </select>
          <select v-model="period" aria-label="Activity period">
            <option value="visit">{{ previous ? 'Since last visit' : 'Last 24h · first visit' }}</option>
            <option value="today">Today</option>
            <option value="1">Last 24 hours</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="all">All scans</option>
            <option value="custom">Custom dates</option>
          </select>
          <template v-if="period === 'custom'"
            ><input type="date" v-model="start" :max="end" aria-label="From" /><input
              type="date"
              v-model="end"
              :min="start"
              aria-label="Through"
          /></template>
          <button aria-label="Refresh" @click="refresh()" :disabled="busy">{{ busy ? '…' : '↻' }}</button>
        </div>
      </div>
      <p v-if="storageError" role="alert">Browser storage unavailable. Changes may not persist.</p>
      <p v-if="error" role="alert">
        Refresh failed. {{ data ? 'Showing the last loaded data.' : 'Market unavailable.' }}
        <button @click="refresh()">Retry</button>
      </p>
      <p v-else-if="!data" role="status">Loading Sofia listings…</p>
      <template v-if="data">
        <div v-if="notifications.length" role="status" class="tools strip">
          <button class="primary" @click="openAlerts">
            {{ prefs.alerts === 'daily' ? 'Daily summary' : 'Watchlist' }} · {{ notifications.length }} new
            changes · Review unread →
          </button>
          <button @click="prefs.pending = []">Dismiss</button>
        </div>
        <p
          v-if="
            !scans.some((s) => s.status === 'complete') &&
            !events.length &&
            page !== 'watchlist' &&
            !(page === 'map' && inventory)
          "
          class="warning"
        >
          No completed scans for this period and portal selection. Change counts have no coverage.
        </p>
        <p v-if="health.some((h) => h.state !== 'Complete')" role="status" class="warning">
          Partial coverage ·
          <span v-for="h in health.filter((h) => h.state !== 'Complete')" :key="h.source"
            >{{ portalName(h.source) }} — {{ h.state }} &nbsp;</span
          >
        </p>
        <div class="tools filters">
          <input
            type="search"
            v-model="filters.query"
            placeholder="District, type or ID"
            aria-label="Search"
          />
          <button :aria-expanded="filtersOpen" aria-controls="property-filters" @click="filtersOpen = !filtersOpen">
            Filters {{ filtersOpen ? '−' : '+' }}
          </button>
          <button @click="clear">Reset</button>
          <button v-for="chip in propertyChips" :key="chip.key" class="filter-chip"
            :aria-label="'Remove ' + chip.label" @click="filters[chip.key] = ''">
            {{ chip.label }} ×
          </button>
          <button v-if="filters.polygon?.length" class="filter-chip" aria-label="Clear area"
            @click="filters.polygon = []">Drawn area ×</button>
          <div v-show="filtersOpen" id="property-filters" class="tools">
            <select v-model="filters.source" aria-label="Source">
              <option value="">All portals</option>
              <option v-for="p in portals" :key="p" :value="p">{{ portalName(p) }}</option>
            </select>
            <select v-model="filters.type" aria-label="Property type">
              <option value="">All types</option>
              <option v-for="t in types" :key="t">{{ t }}</option>
            </select>
            <select v-model="filters.district" aria-label="Neighborhood">
              <option value="">All neighborhoods</option>
              <option v-for="d in districts" :key="d">{{ d }}</option>
            </select>
            <select v-model="filters.location" aria-label="Location">
              <option value="">All locations</option>
              <option value="mapped">Mapped</option>
              <option value="none">No pin</option>
            </select>
            <input
              v-model="filters.max"
              type="number"
              min="0"
              placeholder="Max €"
              aria-label="Maximum price"
            />
            <input
              v-model="filters.min"
              type="number"
              min="0"
              placeholder="Min m²"
              aria-label="Minimum area"
            />
            <input
              v-model="filters.rate"
              type="number"
              min="0"
              placeholder="Max €/m²"
              aria-label="Maximum price per square metre"
            />
            <input v-model="searchName" placeholder="Search name" aria-label="Search name" />
            <button @click="save" :disabled="!searchName.trim()">Save property filters</button>
          </div>
        </div>
        <p v-if="areaError && (page === 'map' || page === 'overview')" role="status" class="warning">
          Neighborhood boundaries unavailable. Pins and lists still work.
          <button @click="loadAreas">Retry</button>
        </p>
        <div v-if="page === 'overview'" class="metrics">
          <button @click="showInventory">
            <span>Active now</span><strong>{{ active.length }}</strong
            ><small>{{ active.length - mapped(active) }} without pins</small>
          </button>
          <button
            v-for="metric in counts.filter((c) => ['new', 'cut', 'increase', 'withdrawn', 'relisted'].includes(c.id))"
            :key="metric.id"
            @click="activity(metric.id)"
            :data-kind="metric.id"
          >
            <span>{{ metric.name }}</span
            ><strong>{{ metric.count }}</strong
            ><small>View events →</small>
          </button>
        </div>
        <div v-if="page === 'overview' || page === 'activity'" :class="{ columns: page === 'overview' }">
          <section>
            <div class="heading">
              <h2>
                {{ page === 'overview' ? 'Latest activity' : filtered.length + ' events' }}
                <small>· {{ filtered.filter((e) => !reviewed.has(e.id)).length }} unread</small>
              </h2>
              <button v-if="page === 'overview'" @click="activity()">All activity →</button>
              <div v-else class="tools">
                <button
                  @click="
                    () => {
                      inventory = false
                      router.push(url('map'))
                    }
                  "
                >
                  Map results
                </button>
                <button @click="reviewAll">Mark results reviewed</button>
              </div>
            </div>
            <div v-if="page === 'activity'" class="tools">
              <select v-model="kind" aria-label="Change type">
                <option value="">All changes</option>
                <option v-for="c in counts" :key="c.id" :value="c.id">{{ c.name }} ({{ c.count }})</option>
              </select>
              <input
                v-model="percent"
                type="number"
                min="0"
                placeholder="Min change %"
                aria-label="Minimum percentage change"
              />
              <label><input v-model="unread" type="checkbox" /> Unread only</label>
              <label><input v-model="watched" type="checkbox" /> Watched only</label>
            </div>
            <div v-for="e in visible" :key="e.id" class="row" :class="{ seen: reviewed.has(e.id) }">
              <button class="event" @click="selected = key(e)">
                <span
                  ><b class="tag" :data-kind="eventType(e)">{{ labels[eventType(e)] }}</b
                  ><small>{{ sofiaDate(e.at) }}</small></span
                >
                <span
                  ><OfferPhoto :offer="offer(e)" thumbnail />
                  <b>{{ category(offer(e)) }} · {{ offer(e).neighborhood || 'Sofia' }}</b>
                  <small
                    >{{ portalName(e.source) }} · #{{ e.offer_id }}
                    {{ mapOffer(offer(e)) ? '' : '· No pin' }}</small
                  >
                  <small v-if="e.kind === 'terms_changed'">{{
                    changes(e).join(' · ') || 'Listing refreshed'
                  }}</small>
                </span>
                <span class="money">
                  <small v-if="e.kind === 'price_changed'">{{ price(e.before, '—') }} →</small>
                  {{ price(e.after || e.before) }}
                  <small v-if="changeLabel(e)">{{ changeLabel(e) }}</small>
                </span>
              </button>
              <button
                class="icon"
                :aria-label="reviewed.has(e.id) ? 'Mark unread' : 'Mark reviewed'"
                :title="reviewed.has(e.id) ? 'Mark unread' : 'Mark reviewed'"
                @click="toggle(prefs.reviewed, e.id)"
              >
                {{ reviewed.has(e.id) ? '✓' : '●' }}
              </button>
            </div>
            <p v-if="!visible.length" class="empty">
              No matching events in the available scans. Try a longer period or reset filters.
            </p>
            <button v-if="page === 'activity' && filtered.length > limit" @click="limit += 50">
              Show more
            </button>
            <p class="foot">
              Sofia time · First seen is the first observation. Withdrawal does not confirm a transaction.
            </p>
          </section>
          <aside v-if="page === 'overview'">
            <section>
              <div class="heading">
                <h2>{{ fallback ? 'Active inventory' : 'Activity map' }}</h2>
                <button
                  @click="
                    () => {
                      inventory = fallback
                      router.push(url('map'))
                    }
                  "
                >
                  Explore →
                </button>
              </div>
              <MarketMap
                v-model:view="mapView"
                @expand="openPreviewMap"
                :polygon="filters.polygon"
                :offers="fallback ? active : changed"
                :areas="fallback ? activeAreas : changedAreas"
                :sale="sale"
                :flags="flags"
                highlight=""
                @pick="pickMarker"
                @update:neighborhood="chooseNeighborhood"
              />
              <p v-if="fallback" class="foot">
                {{
                  changed.length
                    ? 'All ' + changed.length + ' changed offers lack pins.'
                    : 'No changes in this period.'
                }}
                Active inventory · {{ activeCoverage }}
              </p>
              <p v-else class="foot">
                {{ changedCoverage }}
              </p>
            </section>
            <section>
              <details>
                <summary>Portal scans · Last success in Sofia</summary>
                <div class="source" v-for="h in health" :key="h.source">
                  <b>{{ portalName(h.source) }}</b
                  ><small>{{ h.clock ? sofiaDate(h.clock) : '—' }}</small
                  ><span :class="{ bad: h.state !== 'Complete' }">{{ h.state }}</span>
                </div>
              </details>
            </section>
            <ManualListings
              v-if="!sale"
              :period="period"
              :now="now"
              :previous="previous"
              :start="start"
              :end="end"
            />
            <button class="primary" @click="activity('', true)">
              Watchlist · {{ updates.length }} unread changes →
            </button>
          </aside>
        </div>
        <MarketStats
          v-if="page === 'analytics'"
          :events="events"
          :scans="scans"
          :offers="active"
          :sale="sale"
          @day="day"
          @district="district"
        />
        <template v-if="page === 'watchlist' || page === 'map'">
          <div v-if="page === 'map'" class="tools strip">
            <button
              :class="{ primary: inventory }"
              @click="
                () => {
                  inventory = true
                  clearEvent()
                }
              "
            >
              Active now
            </button>
            <button :class="{ primary: !inventory }" @click="inventory = false">Changes</button>
            <small v-if="!inventory && (unread || watched || percent)"
              >{{ unread ? 'Unread · ' : '' }}{{ watched ? 'Watched · ' : ''
              }}{{ percent ? 'Minimum ' + percent + '%' : '' }}</small
            >
            <select v-if="!inventory" v-model="kind" aria-label="Map change">
              <option value="">All changes</option>
              <option v-for="c in counts" :key="c.id" :value="c.id">{{ c.name }}</option>
            </select>
            <button
              v-for="v in ['list', 'split', 'map']"
              :key="v"
              :class="{ primary: v === mode }"
              @click="mode = v"
            >
              {{ v }}
            </button>
            <small>{{ inventory ? activeCoverage : changedCoverage }}</small>
          </div>
          <section v-else>
            <div class="heading">
              <h2>Saved searches</h2>
              <button @click="activity('', true)">{{ updates.length }} unread · View activity →</button>
            </div>
            <div class="tools">
              <label
                >In-app alerts
                <select v-model="prefs.alerts" @change="resetAlerts">
                  <option value="off">Off</option>
                  <option value="live">On each refresh</option>
                  <option value="daily">Daily summary</option>
                </select>
              </label>
              <small
                >Checked when this market is open. Daily summaries appear on the first refresh of a new Sofia
                day.</small
              >
            </div>
            <p>Star offers or save a search under Filters. Stored on this browser for this market.</p>
            <div v-for="(s, i) in prefs.searches" :key="i" class="tools">
              <button
                @click="
                  () => {
                    filters = { ...s.filters }
                    showInventory()
                  }
                "
              >
                {{ s.name }} · {{ offers.filter((o) => matches(o, s.filters)).length }} active
              </button>
              <button @click="prefs.searches.splice(i, 1)">Remove</button>
            </div>
          </section>
          <div :class="{ split: page === 'map' && mode === 'split' }">
            <section v-if="page === 'watchlist' || mode !== 'map'" ref="resultsPane" class="results">
              <div v-show="!inPanel || !current">
                <div class="result-heading">
                  <h2 aria-live="polite">{{ results.length }} offers</h2>
                  <small v-if="split && !neighborhood">In map view</small>
                </div>
                <button v-if="split && (neighborhood || picked)" class="map-choice" @click="resetMapSelection">
                  {{ neighborhood ? neighborhood + ' · No exact pins' : 'Nearest to selection first' }} ×
                </button>
                <p v-if="split && !results.length" class="foot">
                  Move the map or zoom out. <button @click="mode = 'list'">All filtered offers</button>
                </p>
                <div
                  v-for="o in results.slice(0, limit)"
                  :key="key(o)"
                  class="row"
                  :class="{ lit: hover === key(o) || (split && picked?.ids.has(key(o))) }"
                  @mouseenter="hover = key(o)"
                  @mouseleave="hover = ''"
                >
                  <button class="cardrow" @click="selected = key(o)">
                    <OfferPhoto :offer="o" thumbnail />
                    <b>{{ category(o) }} · {{ o.neighborhood || 'Sofia' }}</b>
                    <small
                      >{{ portalName(o.source) }} · #{{ o.offer_id }} · {{ areaLabel(o) }}
                      {{ mapOffer(o) ? '' : '· No pin' }}</small
                    >
                    {{ rentLabel(o, sale) }}
                    <small v-if="flags.has(key(o))">{{
                      labels[flags.get(key(o)) as keyof typeof labels]
                    }}</small>
                    <small
                      >{{ o.lifecycle }}
                      {{ o.missing_count && o.lifecycle === 'active' ? '· Missing from last scan' : '' }}</small
                    >
                  </button>
                  <button
                    class="icon"
                    aria-label="Watch offer"
                    :aria-pressed="prefs.stars.includes(key(o))"
                    @click="toggle(prefs.stars, key(o))"
                  >
                    {{ prefs.stars.includes(key(o)) ? '★' : '☆' }}
                  </button>
                </div>
                <button v-if="results.length > limit" @click="limit += 50">Show more</button>
              </div>
            </section>
            <MarketMap
              v-if="page === 'map'"
              v-show="mode !== 'list'"
              v-model:view="mapView"
              class="bigmap"
              editable
              :full-screen="mode === 'map'"
              :polygon="filters.polygon"
              @area="filters.polygon = $event"
              :offers="list"
              :areas="areas"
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
        </template>
        <Teleport v-if="current" :disabled="!inPanel" :to="resultsPane || 'body'">
          <OfferDrawer
            :inline="inPanel"
            :key="selected"
            :offer="current"
            :nearby="
              offers
                .filter(
                  (o) =>
                    o.neighborhood &&
                    o.neighborhood === current?.neighborhood &&
                    category(o) === category(current!) &&
                    key(o) !== selected,
                )
                .slice(0, 5)
            "
            :sale="sale"
            :events="data.events.filter((e) => key(e) === selected)"
            :starred="prefs.stars.includes(selected)"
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
.monitor nav a {
  padding: 21px 12px 18px;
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
.monitor button:where(:not(.maplibregl-ctrl button, .pin)),
.monitor select,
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
.monitor select {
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
.monitor button:hover:not(:disabled),
.monitor select:hover {
  border-color: var(--accent);
}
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
.monitor .filters button[aria-expanded=true] { border-color: var(--accent); }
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
  max-height: 68dvh;
  overflow: auto;
}
.monitor .strip button {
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
@media (max-width: 780px) {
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
    padding: 13px 4px;
    font-size: clamp(11px, 3.25vw, 14px);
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
  .monitor .tools > * {
    min-width: 0;
  }
  .monitor .tools :focus-visible { outline: 2px solid #ffbc98; outline-offset: 2px; }
  .monitor .tools button, .monitor button.icon { min-height: 44px; }
  .monitor button.icon { width: 44px; }
  .monitor input:not([type='checkbox']), .monitor select, .monitor textarea {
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
  .monitor main > .heading button[aria-label="Refresh"] {
    position: absolute;
    top: 4px;
    right: 0;
    width: 44px;
    font-size: 20px;
    padding: 0;
  }
  .monitor main > .heading :is(select, input) { width: 100%; max-width: none; }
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
    .monitor main > .heading select { grid-column: 1 / -1; }
    .monitor .filters input[type=search] { flex-basis: 100%; }
    .monitor .filters > button:not(.filter-chip) { flex: 1 0 42%; }
  }
  .monitor h1 {
    font-size: 26px;
  }
}
</style>
