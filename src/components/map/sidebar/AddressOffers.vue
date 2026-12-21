<script setup lang="ts">
import { computed, ref } from 'vue';
import { useLayerStore } from '@/stores/layerStore';
import { locationLabel, areaLabel, portalName, rentLabel, addressLink, rentChange, sofiaDate, type AddressOffer } from '@/api/adresLocations';

const store = useLayerStore();
const layer = store.adresLocations;
const tab = ref<'map' | 'unplaced' | 'archive' | 'changes'>('map');
const changes = computed(() => [...layer.listings, ...layer.unplaced]
  .filter(o => rentChange(o)?.delta)
  .sort((a, b) => Date.parse(b.history![0]!.observed_at) - Date.parse(a.history![0]!.observed_at)));
const up = computed(() => changes.value.filter(o => rentChange(o)!.delta > 0).length);
const down = computed(() => changes.value.length - up.value);
const tabs = computed(() => [
  { id: 'changes', label: 'Changes', rows: changes.value },
  { id: 'map', label: 'On map', rows: layer.listings },
  { id: 'unplaced', label: 'No pin', rows: layer.unplaced },
  { id: 'archive', label: 'Archive', rows: layer.archive },
] as const);
const query = ref('');
const stamp = (value: string | null) => value ? new Date(value).toLocaleString('en-GB', {
  timeZone: 'Europe/Sofia', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
}) : 'No scan';
const results = computed(() => {
  const match = query.value.toLowerCase().trim();
  return tabs.value.find(t => t.id === tab.value)!.rows.filter(o =>
    [o.property_type, o.neighborhood, o.offer_id].join(' ').toLowerCase().includes(match))
    .map(o => ({ o, change: rentChange(o) }));
});
function locate(o: AddressOffer) {
  const map = store.mapInstance;
  if (!map || o.lat == null || o.lng == null) return;
  map.easeTo({ center: [o.lng, o.lat], zoom: 15 });
  layer.openOffer(map, { ...o, lat: o.lat, lng: o.lng });
}
</script>

<template>
  <section class="rentals" aria-label="Commercial rentals">
    <p v-if="layer.failed" role="status">Refresh failed. Retrying shortly.</p>
    <template v-if="layer.observedAt">
      <header><strong>{{ layer.listings.length + layer.unplaced.length }} rentals</strong> Sofia · Last scan</header>
      <div v-for="(clock, source) in layer.clocks" :key="source" class="clock">
        <span>{{ portalName(source) }}</span><time>{{ stamp(clock) }}</time>
      </div>
      <div class="filters">
        <select v-model="layer.filters.source" aria-label="Rental portal">
          <option value="">All portals</option>
          <option value="address">Address.bg</option>
          <option value="bgproperties">BulgarianProperties</option>
        </select>
        <select v-model="layer.filters.kind" aria-label="Property type">
          <option value="">All types</option>
          <option v-for="kind in layer.kinds" :key="kind">{{ kind }}</option>
        </select>
        <input v-model.number="layer.filters.maxRent" type="number" min="0" placeholder="Max € / month" aria-label="Maximum monthly rent in euros" />
        <input v-model.number="layer.filters.minArea" type="number" min="0" placeholder="Min area m²" aria-label="Minimum area in square metres" />
      </div>
      <button v-if="Object.values(layer.filters).some(v => v !== '')" class="locate"
        @click="Object.assign(layer.filters, {source:'',kind:'',maxRent:'',minArea:''})">Clear filters</button>
      <div class="switches">
        <button v-for="group in tabs" :key="group.id" :aria-pressed="tab === group.id"
          @click="tab = group.id">{{ group.label }}<br><b>{{ group.rows.length }}</b></button>
      </div>
      <p v-if="tab === 'changes'">
        <span class="up">↑ {{ up }} higher</span> · <span class="down">↓ {{ down }} lower</span> · Latest rent changes
      </p>
      <p v-if="tab === 'archive'">Past listings · Last observed asking rents</p>
      <input v-model="query" type="search" aria-label="Search rentals" placeholder="Neighborhood, type or offer ID" />
      <div :key="tab + query" class="rows">
        <article v-for="{ o, change } in results" :key="o.source + ':' + o.offer_id">
          <small class="portal">{{ portalName(o.source) }}{{ o.vat && o.vat !== 'unknown' ? ' · VAT ' + o.vat : '' }}</small>
          <div>
            <b>{{ o.neighborhood || 'Sofia' }}</b>
            <b>{{ rentLabel(o) }}</b>
          </div>
          <div>
            <span>{{ o.property_type }} · {{ areaLabel(o) }}</span>
            <a v-if="addressLink(o.url)" :href="addressLink(o.url)" target="_blank" rel="noopener noreferrer">#{{ o.offer_id }} ↗</a>
          </div>
          <small v-if="o.missing_count && tab !== 'archive'">Missing from latest scan</small>
          <small v-if="tab === 'archive'">{{ o.lifecycle === 'withdrawn' ? 'Withdrawn' : 'Historical only' }} · Last seen {{ o.scraped_at && sofiaDate(o.scraped_at) }}</small>
          <template v-if="tab !== 'archive'">
            <a v-for="candidate in layer.possibleMatches.get(o.source + ':' + o.offer_id)" :key="candidate.url"
              class="candidate" :href="addressLink(candidate.url)" target="_blank" rel="noopener noreferrer"
              title="Same type, within 100 m and 3% of area. Locations are approximate.">
              Possible match · {{ portalName(candidate.source) }} #{{ candidate.offer_id }} ↗
            </a>
          </template>
          <details>
            <summary>
              <span v-if="change" :class="{ up: change.delta > 0, down: change.delta < 0 }">
                {{ change.label }} from €{{ change.previous.price_eur?.toLocaleString() }}
              </span>
              <span v-else>Rent history</span>
              <span v-if="change?.areaChanged"> · Area changed</span>
            </summary>
            <div v-for="point in o.history" :key="point.observed_at" class="point">
              <time :datetime="point.observed_at">{{ sofiaDate(point.observed_at) }} {{ point.baseline ? '· Snapshot' : '' }}</time>
              <span>{{ rentLabel(point) }}
                <template v-if="point.area_sqm"> · {{ areaLabel(point) }}</template>
                <template v-if="point.price_per_sqm != null"> · €{{ point.price_per_sqm }}/m²</template>
              </span>
            </div>
            <small>First observations and changes · Sofia time</small>
          </details>
          <template v-if="tab !== 'archive' && o.resolution">
            <small>{{ locationLabel(o.resolution) }}{{ o.resolution.shared ? ' · Shared pin' : '' }}</small>
            <button class="locate" @click="layer.inspect(o)">
              {{ o.resolution.status === 'land' ? 'Show neighborhood' : o.resolution.unit_id ? 'Open unit' : o.resolution.building_id ? 'Open building' : 'Review on cadastre' }} →
            </button>
          </template>
          <button v-if="tab !== 'archive' && o.lat != null && !o.resolution?.building_id" class="locate" @click="locate(o)">Show on map →</button>
        </article>
        <p v-if="!results.length">No matching rentals</p>
      </div>
    </template>
    <p v-else-if="!layer.failed">Waiting for the first scan · Snapshot pins only</p>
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
