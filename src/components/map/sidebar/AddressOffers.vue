<script setup lang="ts">
import { businessSelector } from '@/businessSelector'
import { commercialLabel } from '@/composables/commercialListings'
import OfferEvidence from '@/components/monitor/OfferEvidence.vue'
import TimeOnMarket from '@/components/TimeOnMarket.vue'
import { portalOverdue, offerTerms } from '@/components/monitor/offerEvidence'
import MetroNearby from '@/components/MetroNearby.vue'
import { tr, regionalLocale } from '@/language'
import AppSelect from '@/components/ui/AppSelect.vue'
import ListingDistrict from '../ListingDistrict.vue'
import NeighborhoodPrices from '@/components/NeighborhoodPrices.vue'
import MapLoader from '@/components/ui/MapLoader.vue'
import OfferPhoto from '@/components/OfferPhoto.vue'
import { onScopeDispose, toRef, computed, nextTick, ref, shallowRef, watch } from 'vue';
import { useLayerStore } from '@/stores/layerStore';
import { category, listingMatches, locationLabel, areaLabel, portalName, rentLabel, addressLink, sofiaDate, matchListings, type AddressOffer } from '@/api/adresLocations';

import { eventType, key, type Event as MarketEvent } from '@/api/monitor';
import SaleInspection from '@/components/map/SaleInspection.vue'
import ComparableOffers from '@/components/ComparableOffers.vue'
import ListingHistory from '@/components/ListingHistory.vue';
import PriceEvent from '@/components/PriceEvent.vue';
import { mapResults, offerId, type Bounds } from '@/api/mapResults';

defineEmits<{ saveOffer: [offer: AddressOffer] }>()
const store = useLayerStore();
const layer = store.adresLocations;
const now = ref(Date.now());
const refreshClock = setInterval(() => { now.value = Date.now(); }, 60000);
onScopeDispose(() => clearInterval(refreshClock));
type Tab = 'inventory' | 'map' | 'unplaced' | 'archive' | 'changes';
const tab = toRef(layer, 'tab');
const extraView = computed(() => tab.value === 'map' ? undefined :
  tab.value === 'inventory' ? 'inventory' : tab.value === 'changes' ? 'activity' : tab.value === 'unplaced' ? 'no-pin' : 'archive');
const extraPage = computed(() => extraView.value ? layer.extra[extraView.value] : undefined);
const observed = computed(() => ({
  clocks: extraPage.value?.clocks ?? layer.clocks,
  scan_status: extraPage.value?.scan_status ?? layer.scanStatus,
}));
function loadExtra(more = false) {
  if (extraView.value) void layer.loadExtra(extraView.value, more);
}
watch([extraView, extraPage, layer.filters, () => layer.publication, () => layer.hasSnapshot, () => layer.minimumCut, () => layer.districtSearch], () => {
  if (layer.hasSnapshot && !extraPage.value) loadExtra();
}, { flush: 'post', immediate: true });
function selectTab(id: Tab) {
  tab.value = id;
}
let inspection: AbortController | undefined;
function beginInspection() {
  inspection?.abort();
  inspection = new AbortController();
  return inspection;
}
watch([tab, layer.filters, () => layer.publication, () => layer.sale, () => layer.showAdresLocations], () => inspection?.abort());
const bounds = shallowRef<Bounds>();
const rows = ref<HTMLElement>();
const commercialSummary = ref<HTMLElement>()
// A map action may change both the district and the active market. Wait for
// the new inventory before scrolling into the results, especially on phones.
if (businessSelector) {
  watch([() => store.commercialSearch.request, commercialSummary, extraPage, tab], ([request, summary, page, active]) => {
    if (!request || !summary || !page || active !== 'inventory') return
    store.commercialSearch.request = undefined
    rows.value?.scrollTo(0,0)
    summary.focus({preventScroll:true})
    summary.scrollIntoView({block:'start'})
  }, {flush:'post'})
}
const onMap = computed(() => mapResults(layer.listings, bounds.value, layer.picked));
watch(() => store.mapInstance, (map, _, cleanup) => {
  if (!map) return;
  const update = () => {
    const b = map.getBounds();
    bounds.value = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    if (tab.value === 'map') {
      const pick = layer.picked;
      if (pick && !b.contains(pick.center)) layer.picked = undefined;
      rows.value?.scrollTo(0, 0);
    }
  };
  update();
  map.on('moveend', update);
  cleanup(() => map.off('moveend', update));
}, { immediate: true });
watch(() => layer.picked, async pick => {
  if (!pick) return;
  tab.value = 'map';
  query.value = '';
  limit.value = 50;
  await nextTick();
  rows.value?.scrollTo(0, 0);
  rows.value?.scrollIntoView({ block: 'start' });
});
const up = computed(() => layer.changes.filter(o => eventType(o.event) === 'increase').length);
const down = computed(() => layer.changes.filter(o => eventType(o.event) === 'cut').length);
const neutral = computed(() => layer.changes.length - up.value - down.value);
const tabs = computed(() => [
  ...(businessSelector || layer.oblast || layer.filters.district ? [{ id: 'inventory' as const, label: 'All', rows: layer.extra.inventory?.offers ?? [] }] : []),
  { id: 'changes', label: tr('Changes'), rows: layer.changes },
  { id: 'map', label: tr('In view'), rows: onMap.value },
  { id: 'unplaced', label: tr('No pin'), rows: layer.unplaced },
  { id: 'archive', label: tr('Archive'), rows: layer.archive },
] as const);
const query = toRef(layer, 'search');
const districtInput = ref(layer.districtSearch);
watch(() => layer.districtSearch, value => { districtInput.value = value; });
watch(districtInput, (value, _, cleanup) => {
  const timer = setTimeout(() => { layer.districtSearch = value.trim(); }, 250);
  cleanup(() => clearTimeout(timer));
});
watch([() => layer.sale, () => layer.oblast], () => {
  districtInput.value = '';
  query.value = '';
  tab.value = businessSelector || layer.oblast ? 'inventory' : 'map';
});
watch(() => layer.oblast ? layer.filters.settlement : layer.filters.district, name => {
  if (name && (tab.value === 'map' || tab.value === 'unplaced')) tab.value = 'inventory';
  if (!businessSelector && !layer.oblast && !name && tab.value === 'inventory') tab.value = 'map';
});
const globalSearch = computed(() => tab.value === 'unplaced' || tab.value === 'inventory');
const limit = ref(50);
watch([query, tab, layer.filters, () => layer.minimumCut, () => layer.districtSearch], () => { limit.value = 50; });
const stamp = (value?: string | null) => value ? new Date(value).toLocaleString(regionalLocale.value, {
  timeZone: 'Europe/Sofia', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
}) : tr('No scan');
const results = computed(() => {
  const match = query.value.toLowerCase().trim();
  const selected: (AddressOffer & { event?: MarketEvent })[] = tabs.value.find(t => t.id === tab.value)?.rows ?? [];
  if (!match || globalSearch.value) return selected;
  return selected.filter(o => listingMatches(o, match));
});
const visible = computed(() => results.value.slice(0, limit.value));
const candidates = computed(() => tab.value === 'archive'
  ? new Map<string, AddressOffer[]>()
  : matchListings(layer.matchInventory, new Set(visible.value.map(offerId))));
function retry() {
  void layer.refresh(store.mapInstance, true);
}
function locate(o: AddressOffer) {
  const map = store.mapInstance;
  if (!map || o.lat == null || o.lng == null) return;
  map.easeTo({ center: [o.lng, o.lat], zoom: 15 });
  layer.pickOffer({ ...o, lat: o.lat, lng: o.lng });
}
</script>

<template>
  <section class="rentals" :class="{ commercial: businessSelector }" :aria-label="tr('Sofia listings')">
    <div v-if="layer.sale && !businessSelector" class="switches region" role="group" :aria-label="tr('Sales region')">
      <button :aria-pressed="!layer.oblast" @click="layer.setRegion(false)">{{ tr('Sofia city') }}</button>
      <button :aria-pressed="layer.oblast" @click="layer.setRegion(true)">{{ tr('Sofia Oblast') }}</button>
    </div>
    <MapLoader v-if="layer.loading" variant="inline"
      :label="$t(layer.hasSnapshot ? 'loading.updatingListings' : 'loading.listings')" />
    <div v-else-if="layer.failed">
      <p role="status">{{ layer.hasSnapshot ? tr('Could not refresh. Showing the last loaded listings.') : tr('Listings are temporarily unavailable.') }}</p>
      <button class="locate" @click="retry">{{ tr('Retry') }}</button>
    </div>
    <template v-if="layer.hasSnapshot && !businessSelector">
      <header><strong>{{ layer.inventoryCount }} {{ layer.sale ? tr('properties for sale') : tr('rentals') }}</strong> {{ layer.oblast ? tr('Sofia Oblast') : tr('Sofia') }} {{ tr('· Last success') }}</header>
      <div v-for="(clock, source) in layer.clocks" :key="source" class="clock">
        <span>{{ portalName(source) }}
          <small v-if="layer.scanStatus[source] === 'running'"> {{ tr('· Scanning') }}</small>
          <small v-if="layer.scanStatus[source] === 'failed'" class="up"> {{ tr('· Scan failed') }}</small>
          <small v-else-if="portalOverdue(clock, layer.sale, now, source, layer.oblast)" class="up"> · {{ tr('Portal overdue') }}</small>
        </span><time>{{ stamp(clock) }}</time>
      </div>
    </template>
    <template v-if="layer.hasSnapshot || businessSelector">
      <template v-if="layer.oblast">
        <p>{{ layer.inventoryCount - (layer.unplacedCount ?? 0) }} {{ tr('with coordinates · All includes listings without pins.') }}</p>
        <AppSelect v-if="layer.settlements.length" v-model="layer.filters.settlement" :aria-label="tr('Settlement')"
          :options="[{ value: '', label: 'All settlements' }, ...layer.settlements.map(a => ({ value: a.neighborhood, label: a.neighborhood + ' (' + a.count + ')' }))]" />
        <button v-else class="locate" @click="layer.loadSettlements()">{{ tr('Load settlements') }}</button>
      </template>
      <ListingDistrict v-else />
      <div class="filters" :class="{business:businessSelector}">
        <AppSelect v-if="businessSelector" v-model="layer.filters.kind" :aria-label="tr('Property type')" @open="layer.loadKinds"
          :options="['', ...layer.kinds].map(value => ({ value, label: commercialLabel(value) }))" />
        <AppSelect v-model="layer.filters.source" :aria-label="tr('Listing portal')"
          :options="[
            { value: '', label: 'All portals' },
            { value: 'address', label: 'Address.bg' },
            { value: 'imot', label: 'Imot.bg' },
            ...(layer.clocks.imoti || layer.scanStatus.imoti ? [{ value: 'imoti', label: 'Imoti.bg' }] : []),
            { value: 'home2u', label: 'Home2U' },
            { value: 'bgproperties', label: 'BulgarianProperties' },
          ]" />
        <AppSelect v-if="!businessSelector" v-model="layer.filters.kind" :aria-label="tr('Property type')" @open="layer.loadKinds"
          :options="[{ value: '', label: 'All types' }, ...layer.kinds.map(value => ({ value, label: tr(value) }))]" />
        <input v-model.number="layer.filters.maxRent" type="number" min="0" :placeholder="layer.sale ? tr('Max price €') : tr('Max € / month')" :aria-label="tr('Maximum price in euros')" />
        <input v-model.number="layer.filters.minArea" type="number" min="0" :placeholder="tr('Min area m²')" :aria-label="tr('Minimum area in square metres')" />
        <input v-if="businessSelector" v-model.number="layer.filters.maxArea" type="number" min="0"
          :placeholder="tr('Max area m²')" :aria-label="tr('Maximum area in square metres')" />
      </div>
      <button v-if="Object.values(layer.filters).some(v => v !== '')" class="locate"
        @click="Object.assign(layer.filters, {source:'',kind:'',district:'',settlement:'',maxRent:'',minArea:'',maxArea:''})">{{ tr('Clear filters') }}</button>
      <div v-if="businessSelector && layer.hasSnapshot" ref="commercialSummary" class="commercial-total" tabindex="-1">
        <strong>{{ layer.inventoryCount }} {{ tr(layer.sale ? 'properties for sale' : 'rentals') }} · {{ layer.filters.district || tr('Sofia') }}</strong>
        <span v-if="!layer.filters.district">{{tr('Listings include ads without a map pin. Choose a district to narrow the results.')}}</span>
        <span v-else>{{ tr('Based on advertised district. Listings without a pin are included.') }}</span>
      </div>
      <template v-if="layer.hasSnapshot">
      <NeighborhoodPrices v-if="!businessSelector && layer.sale && !layer.oblast && layer.filters.district"
        :district="layer.filters.district" :kind="layer.filters.kind" :version="layer.publication" />
      <div class="switches">
        <button v-for="group in tabs" :key="group.id" :aria-pressed="tab === group.id"
          @click="selectTab(group.id)">{{ tr(group.label) }}<b v-if="group.id === 'unplaced' && layer.unplacedCount != null"><br>{{ layer.unplacedCount + layer.hiddenPins.length }}</b>
          <b v-else-if="group.id === 'inventory'"><br>{{ layer.inventoryCount }}</b>
          <b v-else-if="group.id === 'map' || (group.id === 'archive' && extraPage) || (group.id === 'changes' && tab === 'changes' && extraPage)"><br>{{ group.rows.length }}</b>
        </button>
      </div>
      <AppSelect v-if="tab === 'changes'" v-model="layer.minimumCut" :aria-label="tr('Minimum price cut')"
        :options="[
          { value: '', label: 'All price updates' },
          { value: '0', label: tr('All price cuts') },
          ...[1, 3, 5, 10, 15, 20].map(pct => ({ value: String(pct), label: tr('Cuts of ') + pct + tr('% or more') })),
        ]" />
      <p v-if="tab === 'unplaced' && layer.hiddenPins.length">
        {{ layer.unplacedCount ?? '—' }} {{ tr('without coordinates ·') }} {{ layer.hiddenPins.length }} {{ tr('hidden pins from the loaded map') }}
      </p>
      <input v-if="globalSearch" v-model="districtInput" maxlength="64" type="search"
        :placeholder="layer.oblast ? tr('Settlement, type or ID') : tr('District, type, address or ID')" :aria-label="tr('Search listings by location, type, address or ID')" />
      <p v-if="tab === 'changes' && extraPage">
        <span class="up">↑ {{ up }} {{ tr('higher') }}</span> · <span class="down">↓ {{ down }} {{ tr('lower') }}</span>
        <span v-if="neutral"> · {{ neutral }} {{ tr('other updates') }}</span> {{ tr('· Loaded events') }}
      </p>
      <p v-if="tab === 'archive'">{{ tr('Past listings · Last observed prices') }}</p>
      <div v-if="extraView && !extraPage">
        <p v-if="layer.extraFailed === extraView" role="status">
          {{ tr('Could not load listings.') }} <button class="locate" @click="loadExtra()">{{ tr('Retry') }}</button>
        </p>
        <MapLoader v-else variant="inline" :label="$t('loading.listings')" />
      </div>
      <template v-else>
        <input v-if="!globalSearch" v-model="query" type="search" :aria-label="tr('Search listings')" :placeholder="tr('Neighborhood or property type')" />
        <button v-if="tab === 'map' && layer.picked" class="locate" @click="layer.picked = undefined">
          {{ tr('Nearest to selection first ×') }}
        </button>
        <div ref="rows" :key="tab + query + layer.districtSearch + JSON.stringify(layer.filters)" class="rows">
          <article v-for="o in visible" :class="{ picked: tab === 'map' && layer.picked?.ids.has(offerId(o)) }" :key="o.event?.id ?? offerId(o)">
            <OfferPhoto :offer="o" thumbnail interactive :sale="layer.sale" :oblast="layer.oblast" />
            <small class="portal">{{ portalName(o.source) }}</small>
            <div>
              <b>{{ o.neighborhood || tr('Sofia') }}</b>
              <b>{{ o.event ? tr('Latest · ') : '' }}{{ rentLabel(o, layer.sale) }}</b>
            </div>
            <PriceEvent v-if="o.event" :event="o.event" :sale="layer.sale" />
            <div>
              <span>{{ businessSelector ? commercialLabel(category(o)) : tr(category(o)) }} · {{ areaLabel(o) || tr('Area unknown') }}</span>
              <a v-if="addressLink(o.url, layer.oblast)" :href="addressLink(o.url, layer.oblast)" target="_blank" rel="noopener noreferrer">{{ tr('Original offer ↗') }}</a>
            </div>
            <small v-if="o.address_text">{{ o.address_text }}</small>
            <OfferEvidence v-if="tab !== 'archive'" :offer="o" :market="observed" :sale="layer.sale"
              :oblast="layer.oblast" :now="now" />
            <template v-else>
              <small>{{ offerTerms(o, layer.sale) }}</small>
              <TimeOnMarket :offer="o" />
            </template>
            <small v-if="o.hiddenPin">{{ tr('Portal pin hidden ·') }} {{ tr(o.hiddenPin) }}</small>
            <small v-if="tab === 'archive'">{{ o.lifecycle === 'withdrawn' ? tr('Withdrawn') : tr('Historical only') }} {{ tr('· Last seen') }} {{ o.scraped_at && sofiaDate(o.scraped_at) }}</small>
            <template v-if="tab !== 'archive'">
              <!-- Group membership and repost URLs carry no independent property type. -->
              <template v-for="(link, i) in businessSelector ? [] : o.reposts" :key="link">
                <a v-if="addressLink(link, layer.oblast)" class="candidate" :href="addressLink(link, layer.oblast)" target="_blank" rel="noopener noreferrer">
                  {{ tr('Matching ad') }} {{ i + 1 }} ↗
                </a>
              </template>
              <template v-for="other in businessSelector ? [] : o.other_listings" :key="other.url">
                <a v-if="addressLink(other.url, layer.oblast)" class="candidate" :href="addressLink(other.url, layer.oblast)" target="_blank" rel="noopener noreferrer">
                  {{ tr('Also on') }} {{ portalName(other.source) }} ↗
                </a>
              </template>
              <a v-for="candidate in candidates.get(offerId(o))" :key="candidate.url"
                class="candidate" :href="addressLink(candidate.url, layer.oblast)" target="_blank" rel="noopener noreferrer"
                :title="tr('Similar listings nearby or matching district, type, area and price. Compare the original ads.')">
                {{ tr('Possible match ·') }} {{ portalName(candidate.source) }} ↗
              </a>
            </template>
            <button v-if="businessSelector && tab !== 'archive' && o.source && !o.event" class="locate"
              @click="$emit('saveOffer',o)">{{ tr('Save as site') }}</button>
            <SaleInspection v-if="layer.sale && !layer.oblast && tab !== 'archive'" :offer="o" :begin="beginInspection" @inspect="layer.inspect($event)" />
            <MetroNearby v-if="!layer.oblast && tab !== 'archive'" :offer="o" />
            <ComparableOffers :publication="extraPage?.version ?? layer.publication" v-if="!layer.oblast && tab !== 'archive' && o.lifecycle === 'active'" :offer="o" :sale="layer.sale" />
            <ListingHistory v-for="ad in businessSelector ? [o] : [o, ...(o.other_listings ?? [])]" :key="key(ad)"
              :label="!businessSelector && o.other_listings?.length ? portalName(ad.source) + ' #' + ad.offer_id + tr(' · Price history') : tr('Price history')"
              :sale="layer.sale" :history="layer.offerHistories.get(key(ad))"
              :loading="layer.historyLoading.has(key(ad))" :error="layer.historyError.has(key(ad))"
              @load="layer.loadHistory(ad)" />
            <template v-if="tab !== 'archive' && o.resolution && !(o.hiddenPin && o.resolution.status === 'land')">
              <small>{{ locationLabel(o.resolution) }}{{ o.resolution.shared ? tr(' · Shared pin') : '' }}</small>
              <button class="locate" @click="layer.inspect(o)">
                {{ o.resolution.status === 'land' ? tr('Show neighborhood') : o.resolution.unit_id ? tr('Open unit') : o.resolution.building_id ? tr('Open building') : tr('Review on cadastre') }} →
              </button>
            </template>
            <button v-if="tab !== 'archive' && o.lat != null && !o.resolution?.building_id" class="locate" @click="locate(o)">{{ tr('Show on map →') }}</button>
          </article>
          <button v-if="results.length > limit" class="locate" @click="limit += 50">
            {{ tr('Show more (') }}{{ results.length - limit }} {{ tr('remaining)') }}
          </button>
          <button v-if="extraPage?.next_offer || extraPage?.next_event" class="locate"
            :disabled="layer.extraLoading === extraView" @click="loadExtra(true)">{{ tr('Load next page') }}</button>
          <button v-if="tab === 'map' && layer.hasMorePins" class="locate"
            :disabled="layer.loading" @click="layer.morePins()">{{ tr('Load more pins in view') }}</button>
          <p v-if="tab === 'map' && layer.clusters.length">{{ tr('Zoom in or select a cluster to see individual listings.') }}</p>
          <p v-else-if="!results.length">{{ tab === 'map' ? tr('No matches in view. Move the map or zoom out.') : tr('No matching listings') }}</p>
        </div>
      </template>
      </template>
    </template>
    <p v-else-if="!layer.failed && !layer.loading">{{ tr('Waiting for the first scan') }}<span v-if="!layer.sale"> {{ tr('· Snapshot pins only') }}</span></p>
  </section>
</template>

<style scoped>
.commercial-total { display:grid; gap:3px; margin:9px 0; scroll-margin-top:12px; }
.commercial-total:focus-visible { outline:2px solid #ffbc98; outline-offset:3px; border-radius:4px; }
.filters.business > :first-child { grid-column:1/-1; }
.filters.business > * { min-width:0; }
.rentals { padding: 10px 12px; color: #bdb7b1; background: #161619; border-radius: 0 0 12px 12px; font-size: 12px; line-height: 1.55; }
header, article div, .switches { display:flex; justify-content:space-between; gap:8px; }
strong, b { color:#f8f6f2; font-weight:600; font-size:13px; }
.switches { margin:9px 0; }
.switches button { flex:1; padding:6px; border-radius:7px; background:#26262a; color:#d5d2cd; }
.switches [aria-pressed=true] { color:#ffb194; background:#3c2824; box-shadow:inset 0 0 0 1px #8e5541; }
.region button { font-size: 13px; padding: 8px; }
.clock { display:flex; justify-content:space-between; }
.filters { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:5px; margin-top:8px; }
.portal { color:#bdb7b1; letter-spacing:.02em; }
.candidate { display:block; white-space:normal; }
.app-select { width:100%; }
input { box-sizing:border-box; width:100%; min-width:0; padding:7px 10px; background:#0f0f12; border:1px solid #39383a; border-radius:7px; color:white; }
.rows { max-height:clamp(210px, 34vh, 400px); overflow:auto; overscroll-behavior:contain; scrollbar-width:thin; }
article.picked { background: #d977571c; border-left: 3px solid #ffad8b; padding-left: 8px; }
article { padding:10px 4px; border-bottom:1px solid #323235; }
.commercial article > div { flex-wrap:wrap; gap:4px 8px; }
.commercial :deep(.find-photos) { color:#ffb194; background:#302724; }
a, .locate { color:#ffad8b; white-space:nowrap; }
a:hover, .locate:hover { text-decoration:underline; }
.locate { display:block; margin-top:4px; }
p { padding:0 0 7px; }
.up { color:#ffb194; }
.down { color:#7ddfb3; }
time, small { color:#bdb7b1; font-size:11px; }
.switches { gap:4px; }
.switches button { padding:5px 1px; font-size:11px; }
@media (max-width: 767px), (pointer: coarse) {
  .rentals { padding: 10px 6px; font-size: 13px; overflow-wrap: anywhere; }
  .rows { max-height: none; overflow: visible; }
  .switches { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .switches button { font-size: 12px; }
  input { font-size: 16px; }
  input, .app-select, button, summary { min-height: 44px; }
  .locate { white-space: normal; }
}
</style>
