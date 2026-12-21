<script setup lang="ts">
import OfferPhoto from '@/components/OfferPhoto.vue'
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { useLayerStore } from '@/stores/layerStore';
import { locationLabel, areaLabel, portalName, rentLabel, addressLink, rentChange, sofiaDate, matchListings, type AddressOffer } from '@/api/adresLocations';

import { mapResults, offerId, type Bounds } from '@/api/mapResults';

const store = useLayerStore();
const layer = store.adresLocations;
type Tab = 'map' | 'unplaced' | 'archive' | 'changes';
const tab = ref<Tab>('map');
const needsDetails = computed(() => tab.value === 'archive' || tab.value === 'changes');
const showDetailsLoading = computed(() => needsDetails.value && !layer.detailsReady);
watch(() => layer.detailsReady, ready => {
  if (!ready && needsDetails.value && layer.hasSnapshot) void layer.loadDetails();
});
watch(() => layer.unplacedReady, ready => {
  if (!ready && tab.value === 'unplaced' && layer.hasSnapshot) void layer.loadUnplaced();
});
function selectTab(id: Tab) {
  tab.value = id;
  if (needsDetails.value) void layer.loadDetails();
  if (id === 'unplaced') void layer.loadUnplaced();
}
watch(() => layer.observedAt, (now, before) => {
  if (!before && now) selectPortal();
}, { immediate: true });
function selectPortal() {
  if (tab.value === 'map' && !layer.listings.length && layer.unplacedCount) selectTab('unplaced');
  else if (tab.value === 'unplaced' && layer.unplacedReady && !layer.unplaced.length && layer.listings.length) selectTab('map');
}
const bounds = shallowRef<Bounds>();
const rows = ref<HTMLElement>();
const onMap = computed(() => mapResults(layer.listings, bounds.value, layer.picked));
watch(() => store.mapInstance, (map, _, cleanup) => {
  if (!map) return;
  const update = () => {
    const b = map.getBounds();
    bounds.value = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    if (tab.value === 'map') {
      const pick = layer.picked;
      if (pick && !onMap.value.some(o => pick.ids.has(offerId(o)))) layer.picked = undefined;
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
const changes = computed(() => (!layer.detailsReady || tab.value !== 'changes' ? [] : layer.detailOffers)
  .filter(o => rentChange(o)?.delta)
  .sort((a, b) => Date.parse(b.history![0]!.observed_at) - Date.parse(a.history![0]!.observed_at)));
const up = computed(() => changes.value.filter(o => rentChange(o)!.delta > 0).length);
const down = computed(() => changes.value.length - up.value);
const tabs = computed(() => [
  { id: 'changes', label: 'Changes', rows: changes.value },
  { id: 'map', label: 'In view', rows: onMap.value },
  { id: 'unplaced', label: 'No pin', rows: layer.unplaced },
  { id: 'archive', label: 'Archive', rows: layer.archive },
] as const);
const query = ref('');
const limit = ref(50);
watch([query, tab, layer.filters], () => { limit.value = 50; });
const stamp = (value: string | null) => value ? new Date(value).toLocaleString('en-GB', {
  timeZone: 'Europe/Sofia', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
}) : 'No scan';
const results = computed(() => {
  const match = query.value.toLowerCase().trim();
  const selected = tabs.value.find(t => t.id === tab.value)!.rows;
  if (!match) return selected;
  return selected.filter(o =>
    [o.property_type, o.neighborhood, o.offer_id].join(' ').toLowerCase().includes(match));
});
const visible = computed(() => {
  return results.value.slice(0, limit.value).map(row => {
    const history = layer.offerHistories.get(offerId(row));
    const o = history ? { ...row, history } : row;
    return { o, change: rentChange(o) };
  });
});
const candidates = computed(() => tab.value === 'archive'
  ? new Map<string, AddressOffer[]>()
  : matchListings(layer.matchInventory, new Set(visible.value.map(({ o }) => offerId(o)))));
function retry() {
  void layer.refresh(store.mapInstance, true);
}
function expandHistory(event: Event) {
  if ((event.currentTarget as HTMLDetailsElement).open) void layer.loadDetails();
}
function locate(o: AddressOffer) {
  const map = store.mapInstance;
  if (!map || o.lat == null || o.lng == null) return;
  map.easeTo({ center: [o.lng, o.lat], zoom: 15 });
  layer.pickOffer({ ...o, lat: o.lat, lng: o.lng });
}
</script>

<template>
  <section class="rentals" aria-label="Sofia listings">
    <p v-if="layer.loading" role="status">
      {{ layer.hasSnapshot ? 'Checking for updated listings…' : 'Loading listings…' }}
    </p>
    <div v-else-if="layer.failed">
      <p role="status">{{ layer.hasSnapshot ? 'Could not refresh. Showing the last loaded listings.' : 'Listings are temporarily unavailable.' }}</p>
      <button class="locate" @click="retry">Retry</button>
    </div>
    <template v-if="layer.observedAt || (layer.sale && layer.hasSnapshot)">
      <header><strong>{{ layer.sale ? layer.inventoryCount : layer.listings.length + layer.unplaced.length }} {{ layer.sale ? 'properties for sale' : 'rentals' }}</strong> Sofia · Last success</header>
      <div v-for="(clock, source) in layer.clocks" :key="source" class="clock">
        <span>{{ portalName(source) }}
          <small v-if="layer.scanStatus[source] === 'running'"> · Scanning</small>
          <small v-if="layer.scanStatus[source] === 'failed'" class="up"> · Scan failed</small>
        </span><time>{{ stamp(clock) }}</time>
      </div>
    </template>
    <template v-if="layer.observedAt || layer.listings.length || layer.unplaced.length || (layer.sale && layer.hasSnapshot)">
      <div class="filters">
        <select v-model="layer.filters.source" aria-label="Listing portal"
          @change="selectPortal">
          <option value="">All portals</option>
          <option value="address">Address.bg</option>
          <option value="imot">Imot.bg</option>
          <option v-if="layer.clocks.imoti || layer.scanStatus.imoti" value="imoti">Imoti.bg</option>
          <option value="home2u">Home2U</option>
          <option value="bgproperties">BulgarianProperties</option>
        </select>
        <select v-model="layer.filters.kind" aria-label="Property type">
          <option value="">All types</option>
          <option v-for="kind in layer.kinds" :key="kind">{{ kind }}</option>
        </select>
        <input v-model.number="layer.filters.maxRent" type="number" min="0" :placeholder="layer.sale ? 'Max price €' : 'Max € / month'" aria-label="Maximum price in euros" />
        <input v-model.number="layer.filters.minArea" type="number" min="0" placeholder="Min area m²" aria-label="Minimum area in square metres" />
      </div>
      <button v-if="Object.values(layer.filters).some(v => v !== '')" class="locate"
        @click="Object.assign(layer.filters, {source:'',kind:'',maxRent:'',minArea:''})">Clear filters</button>
      <div class="switches">
        <button v-for="group in tabs" :key="group.id" :aria-pressed="tab === group.id"
          @click="selectTab(group.id)">{{ group.label }}<b v-if="group.id === 'unplaced' && layer.unplacedCount != null"><br>{{ layer.unplacedCount }}</b>
          <b v-else-if="group.id === 'map' || (group.id === 'archive' && layer.detailsReady) || (group.id === 'changes' && tab === 'changes' && layer.detailsReady)"><br>{{ group.rows.length }}</b>
        </button>
      </div>
      <p v-if="tab === 'changes' && layer.detailsReady">
        <span class="up">↑ {{ up }} higher</span> · <span class="down">↓ {{ down }} lower</span> · Latest price changes
      </p>
      <p v-if="tab === 'archive'">Past listings · Last observed prices</p>
      <div v-if="showDetailsLoading" role="status">
        <p>{{ layer.detailsFailed ? 'Could not load sales history.' : 'Loading sales history…' }}</p>
        <button v-if="layer.detailsFailed" class="locate" @click="layer.loadDetails()">Retry</button>
      </div>
      <div v-else-if="tab === 'unplaced' && !layer.unplacedReady" role="status">
        <p>{{ layer.unplacedFailed ? 'Could not load listings without a pin.' : 'Loading listings without a pin…' }}</p>
        <button v-if="layer.unplacedFailed" class="locate" @click="layer.loadUnplaced()">Retry</button>
      </div>
      <template v-else>
        <input v-model="query" type="search" aria-label="Search listings" placeholder="Neighborhood, type or offer ID" />
        <button v-if="tab === 'map' && layer.picked" class="locate" @click="layer.picked = undefined">
          Nearest to selection first ×
        </button>
        <div ref="rows" :key="tab + query" class="rows">
          <article v-for="{ o, change } in visible" :class="{ picked: tab === 'map' && layer.picked?.ids.has(offerId(o)) }" :key="o.source + ':' + o.offer_id">
            <OfferPhoto :offer="o" thumbnail />
            <small class="portal">{{ portalName(o.source) }}{{ o.vat && o.vat !== 'unknown' ? ' · VAT ' + o.vat : '' }}</small>
            <div>
              <b>{{ o.neighborhood || 'Sofia' }}</b>
              <b>{{ rentLabel(o, layer.sale) }}</b>
            </div>
            <div>
              <span>{{ o.property_type }} · {{ areaLabel(o) || 'Area unknown' }}</span>
              <a v-if="addressLink(o.url)" :href="addressLink(o.url)" target="_blank" rel="noopener noreferrer">#{{ o.offer_id }} ↗</a>
            </div>
            <small v-if="o.address_text">{{ o.address_text }}</small>
            <div v-if="o.price_per_sqm != null || o.floor != null">
              <span v-if="o.price_per_sqm != null">€{{ Number(o.price_per_sqm).toFixed(2) }}/m²</span>
              <span v-if="o.floor != null">{{ o.floor === 0 ? 'Ground floor' : o.floor === -1 ? 'Basement' : 'Floor ' + o.floor }}</span>
            </div>
            <small v-if="tab === 'map' && !o.resolution">Approximate location</small>
            <small v-if="o.hiddenPin">Portal pin hidden · {{ o.hiddenPin }}</small>
            <small v-if="o.missing_count && tab !== 'archive'">Missing from latest scan</small>
            <small v-if="tab === 'archive'">{{ o.lifecycle === 'withdrawn' ? 'Withdrawn' : 'Historical only' }} · Last seen {{ o.scraped_at && sofiaDate(o.scraped_at) }}</small>
            <template v-if="tab !== 'archive'">
              <template v-for="(link, i) in o.reposts" :key="link">
                <a v-if="addressLink(link)" class="candidate" :href="addressLink(link)" target="_blank" rel="noopener noreferrer">
                  Matching ad {{ i + 1 }} ↗
                </a>
              </template>
              <template v-for="other in o.other_listings" :key="other.url">
                <a v-if="addressLink(other.url)" class="candidate" :href="addressLink(other.url)" target="_blank" rel="noopener noreferrer">
                  Also on {{ portalName(other.source) }} ↗
                </a>
              </template>
              <a v-for="candidate in candidates.get(offerId(o))" :key="candidate.url"
                class="candidate" :href="addressLink(candidate.url)" target="_blank" rel="noopener noreferrer"
                title="Similar listings nearby or matching district, type, area and price. Compare the original ads.">
                Possible match · {{ portalName(candidate.source) }} #{{ candidate.offer_id }} ↗
              </a>
            </template>
            <details @toggle="expandHistory">
              <summary>
                <span v-if="change" :class="{ up: change.delta > 0, down: change.delta < 0 }">
                  {{ change.label }} from €{{ change.previous.price_eur?.toLocaleString() }}
                </span>
                <span v-else>Price history</span>
                <span v-if="change?.areaChanged"> · Area changed</span>
              </summary>
              <div v-for="point in o.history" :key="point.observed_at" class="point">
                <time :datetime="point.observed_at">{{ sofiaDate(point.observed_at) }} {{ point.baseline ? '· Snapshot' : '' }}</time>
                <span>{{ rentLabel(point, layer.sale) }}
                  <template v-if="point.area_sqm"> · {{ areaLabel(point) }}</template>
                  <template v-if="point.price_per_sqm != null"> · €{{ point.price_per_sqm }}/m²</template>
                </span>
              </div>
              <template v-if="!layer.detailsReady">
                <small v-if="layer.detailsFailed" role="status">Could not load price history.</small>
                <button class="locate" @click="layer.loadDetails()">{{ layer.detailsFailed ? 'Retry' : 'Load price history' }}</button>
              </template>
              <small v-else>First observations and changes · Sofia time</small>
            </details>
            <template v-if="tab !== 'archive' && o.resolution && !(o.hiddenPin && o.resolution.status === 'land')">
              <small>{{ locationLabel(o.resolution) }}{{ o.resolution.shared ? ' · Shared pin' : '' }}</small>
              <button class="locate" @click="layer.inspect(o)">
                {{ o.resolution.status === 'land' ? 'Show neighborhood' : o.resolution.unit_id ? 'Open unit' : o.resolution.building_id ? 'Open building' : 'Review on cadastre' }} →
              </button>
            </template>
            <button v-if="tab !== 'archive' && o.lat != null && !o.resolution?.building_id" class="locate" @click="locate(o)">Show on map →</button>
          </article>
          <button v-if="results.length > limit" class="locate" @click="limit += 50">
            Show more ({{ results.length - limit }} remaining)
          </button>
          <p v-if="!results.length">{{ tab === 'map' ? 'No matches in view. Move the map or zoom out.' : 'No matching listings' }}</p>
        </div>
      </template>
    </template>
    <p v-else-if="!layer.failed && !layer.loading">Waiting for the first scan<span v-if="!layer.sale"> · Snapshot pins only</span></p>
  </section>
</template>

<style scoped>
.rentals { padding: 10px 12px; color: #bdb7b1; background: #161619; border-radius: 0 0 12px 12px; font-size: 12px; line-height: 1.55; }
header, article div, .switches { display:flex; justify-content:space-between; gap:8px; }
strong, b { color:#f8f6f2; font-weight:600; font-size:13px; }
.switches { margin:9px 0; }
.switches button { flex:1; padding:6px; border-radius:7px; background:#26262a; color:#d5d2cd; }
.switches [aria-pressed=true] { color:#ffb194; background:#3c2824; box-shadow:inset 0 0 0 1px #8e5541; }
.clock { display:flex; justify-content:space-between; }
.filters { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:5px; margin-top:8px; }
.portal { color:#bdb7b1; letter-spacing:.02em; }
.candidate { display:block; white-space:normal; }
input,select { width:100%; min-width:0; padding:7px 10px; background:#0f0f12; border:1px solid #39383a; border-radius:7px; color:white; }
.rows { max-height:clamp(210px, 34vh, 400px); overflow:auto; overscroll-behavior:contain; scrollbar-width:thin; }
article.picked { background: #d977571c; border-left: 3px solid #ffad8b; padding-left: 8px; }
article { padding:10px 4px; border-bottom:1px solid #323235; }
a, .locate { color:#ffad8b; white-space:nowrap; }
a:hover, .locate:hover { text-decoration:underline; }
.locate { display:block; margin-top:4px; }
p { padding:0 0 7px; }
.up { color:#ffb194; }
.down { color:#7ddfb3; }
summary { cursor:pointer; padding:4px 0; color:#e7e1da; font-weight:600; }
article .point { display:grid; gap:0; border-left:2px solid #705446; padding-left:8px; margin:4px 0; color:#faf6f1; }
time, small { color:#bdb7b1; font-size:11px; }
.switches { gap:4px; }
.switches button { padding:5px 1px; font-size:11px; }
@media (max-width: 767px), (pointer: coarse) {
  .rentals { padding: 10px 6px; font-size: 13px; overflow-wrap: anywhere; }
  .rows { max-height: none; overflow: visible; }
  .switches { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .switches button { font-size: 12px; }
  input, select { font-size: 16px; }
  input, select, button, summary { min-height: 44px; }
  summary { padding: 12px 0; }
  .locate { white-space: normal; }
}
</style>
