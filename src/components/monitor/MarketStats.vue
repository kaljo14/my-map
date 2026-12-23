<script setup lang="ts">
import { computed } from 'vue'
import { portalName, sofiaDate } from '@/api/adresLocations'
import { neighborhoodCoverage } from '@/api/marketAreas'
import { boundaryNames } from '@/api/listingDistricts'
import { type MarketPage } from '@/api/monitor'

const props = defineProps<{ market: MarketPage; sale: boolean }>()
defineEmits<{ inventory: []; map: []; area: [name: string]; day: [day: string]; district: [name: string] }>()

const coverage = computed(() => props.market.listing_coverage)
const number = new Intl.NumberFormat('en-GB')
const percent = new Intl.NumberFormat('en-GB', { style: 'percent', maximumFractionDigits: 1 })

const days = computed(() => {
  const counts = { new: 0, withdrawn: 0, cut: 0, increase: 0 }
  const rows = new Map((props.market.scan_days ?? []).map(scan => [scan.day, { ...counts, ...scan }]))
  for (const { day, label, count } of props.market.daily ?? []) {
    const row = rows.get(day) ?? { ...counts, day, completed: 0, portals: 0, baselines: 0 }
    if (label === 'new' || label === 'withdrawn' || label === 'cut' || label === 'increase') row[label] += count
    rows.set(day, row)
  }
  return [...rows.values()].sort((a, b) => b.day.localeCompare(a.day))
})
const peak = computed(() => Math.max(1, ...days.value.map((d) => d.cut + d.increase)))
const scans = computed(() => props.market.scans)
const peakScan = computed(() => Math.max(1, ...scans.value.map((s) => s.total ?? 0)))
const districts = computed(() => props.market.districts ?? [])
const byArea = computed(() => neighborhoodCoverage(districts.value, boundaryNames))
const gapLabels = {
  missing: 'Missing a completed scan on one or both dates.',
  single: 'Choose two different dates to compare prices.',
  sparse: 'Incomplete listing snapshots. This portal is excluded.',
  scope: 'Collection coverage changed between these dates.',
}
const pricing = computed(() => props.market.pricing)
</script>
<template>
  <section v-if="coverage" class="coverage" aria-labelledby="coverage-title">
    <h2 id="coverage-title">{{ sale ? 'Sale' : 'Rental' }} listing coverage</h2>
    <p>All dates · Current property filters · Grouped duplicates count once</p>
    <dl>
      <div>
        <dt>Listings scraped</dt>
        <dd>{{ number.format(coverage.scraped) }}</dd>
        <small>{{ number.format(coverage.scraped - coverage.active) }} withdrawn</small>
      </div>
      <div>
        <dt>Active now</dt>
        <dd>{{ number.format(coverage.active) }}</dd>
        <button type="button" @click="$emit('inventory')">View inventory →</button>
      </div>
      <div>
        <dt>Active with a saved pin</dt>
        <dd>{{ number.format(coverage.pinned) }}</dd>
        <button type="button" @click="$emit('map')">Open map →</button>
      </div>
    </dl>
    <div v-if="coverage.active" class="pin-summary">
      <span>{{ percent.format(coverage.pinned / coverage.active) }} of active listings have saved coordinates</span>
      <span>{{ number.format(coverage.active - coverage.pinned) }} without a pin</span>
      <div class="bar" aria-hidden="true">
        <i :style="{ width: (100 * coverage.pinned) / coverage.active + '%' }" />
      </div>
    </div>
    <p v-else>No active listings match these filters.</p>
    <details v-if="market.portal_coverage?.length" class="portal-coverage">
      <summary>Pin coverage by portal</summary>
      <p>The map hides implausible coordinates. Reviewed pins are included in saved pins.</p>
      <div class="scanlog">
        <table>
          <thead><tr><th>Portal</th><th>Active</th><th>Saved pins</th><th>Reviewed</th><th>Coverage</th></tr></thead>
          <tbody>
            <tr v-for="row in market.portal_coverage" :key="row.portal">
              <th scope="row">{{ portalName(row.portal) }}</th>
              <td>{{ number.format(row.active) }}</td>
              <td>{{ number.format(row.pinned) }}</td>
              <td>{{ number.format(row.reviewed) }}</td>
              <td>{{ row.active ? percent.format(row.pinned / row.active) : '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
    <div v-if="coverage.active && byArea.total" class="areas">
      <b>{{ number.format(byArea.total) }} more listings match a neighborhood</b>
      <p>
        {{ percent.format((coverage.pinned + byArea.total) / coverage.active) }} have a pin or a matching neighborhood.
        {{ number.format(coverage.active - coverage.pinned - byArea.total) }} have neither.
      </p>
      <details>
        <summary>Browse listings without pins by neighborhood ({{ byArea.areas.length }})</summary>
        <p>Choose an area to see its boundary and listings. Individual addresses are unknown.</p>
        <div class="scanlog">
          <button v-for="area in byArea.areas" :key="area.name" type="button" @click="$emit('area', area.name)">
            <span>{{ area.name }}</span><span>{{ number.format(area.count) }} →</span>
          </button>
        </div>
      </details>
    </div>
  </section>
  <section v-if="market.trends?.length" class="trends">
    <h2>Same-listing trends · {{ sale ? 'sale prices' : 'monthly rents' }}</h2>
    <p>
      Median net change in fixed EUR asks, including unchanged ads. Cuts and rises count separate edits.
      Each portal compares its last complete scans on the first and last Sofia dates.
      Only market, date, portal and district filters apply here.
    </p>
    <details v-for="trend in market.trends" :key="trend.source" :open="!trend.gap && !!trend.districts.length">
      <summary>
        <b>{{ portalName(trend.source) }}</b>
        <template v-if="trend.first_day && trend.last_day"> · {{ trend.first_day }} → {{ trend.last_day }}</template>
        <span v-if="trend.gap"> · {{ gapLabels[trend.gap] }}</span>
        <span v-else-if="!trend.districts.length"> · No comparable listings</span>
        <span v-else> · {{ trend.districts.length }} districts</span>
        <span v-if="trend.missing_days" class="warning"> · Days without completed scans · {{ trend.missing_days }}</span>
      </summary>
      <p v-if="trend.first_at && trend.last_at">{{ sofiaDate(trend.first_at) }} → {{ sofiaDate(trend.last_at) }} Sofia</p>
      <div v-if="trend.districts.length" class="scanlog">
        <div v-for="d in trend.districts" :key="d.district" class="trend">
          <b>{{ d.district }}</b>
          <strong>{{ d.median_net > 0 ? '+' : '' }}{{ d.median_net }}% net</strong>
          <span>{{ d.sample }} matched · {{ d.cuts }} cuts · {{ d.rises }} rises</span>
        </div>
      </div>
    </details>
  </section>
  <div class="columns">
    <section>
      <h2>Daily movement</h2>
      <p>Asking-price edits observed by scheduled scans. Initial inventory appears in the scan log.</p>
      <button class="stat" v-for="d in days" :key="d.day" @click="$emit('day', d.day)">
        <b>{{ d.day }}</b>
        <span v-if="d.cut || d.increase" class="bar" aria-hidden="true">
          <i :style="{ width: (100 * d.cut) / peak + '%' }"></i>
          <i :style="{ width: (100 * d.increase) / peak + '%' }"></i>
        </span>
        <span v-if="d.completed || d.new || d.withdrawn || d.cut || d.increase">
          {{ d.cut }} cuts · {{ d.increase }} rises · {{ d.new }} first seen · {{ d.withdrawn }} withdrawn
          <template v-if="d.completed"> · {{ d.completed }} scans across {{ d.portals }} portals</template>
          <template v-if="d.baselines"> · {{ d.baselines }} initial</template>
        </span>
        <span v-else>No completed scans</span>
      </button>
      <p v-if="!days.length">No recorded changes in this period.</p>
      <details>
        <summary>Recent portal scans ({{ scans.length }})</summary>
        <p>
          Source totals before property filters. Only completed scans measure inventory. Missing dates have no
          observations.
        </p>
        <p v-if="!scans.length">No scans in this period.</p>
        <div class="scanlog">
          <div v-for="(s, i) in scans" :key="i" class="scan">
            <b>{{ portalName(s.source) }}</b> · {{ sofiaDate(s.at) }}
            <template v-if="s.status === 'complete' && s.total != null">
              <span class="bar"><i :style="{ width: (100 * s.total) / peakScan + '%' }"></i></span>
              {{ s.total }} observed · {{ s.unplaced ?? '—' }} without pins
              <template v-if="s.baseline"> · Initial inventory</template>
            </template>
            <b v-else> · {{ s.status }}</b>
          </div>
        </div>
      </details>
    </section>
    <section>
      <h2>Current asking prices</h2>
      <p>
        Median €/m²{{ sale ? '' : ' per month' }} · excludes ranges, starting prices and unknown areas. VAT
        terms may differ.
      </p>
      <div class="scan">
        Middle 50% · €{{ pricing?.low ?? '—' }} – €{{ pricing?.high ?? '—' }} per m² ({{ pricing?.priced ?? 0 }}
        priced)
      </div>
      <div class="scan">
        Median observed span · {{ pricing?.span ?? '—' }} days ({{ pricing?.offers ?? 0 }} offers)
        <p>First to last live observation, including gaps. Actual listing dates may differ.</p>
      </div>
      <button class="stat" v-for="d in districts" :key="d.name" @click="$emit('district', d.name)">
        <b>{{ d.name }}</b> · {{ d.count }} active
        <span style="float: right">{{ d.median ?? '—' }} ({{ d.n }} priced)</span>
      </button>
    </section>
  </div>
</template>
<style scoped>
.coverage, .trends { margin-bottom: 20px; }
.coverage dl {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 18px 0;
}
.coverage dl > div + div {
  padding-left: 24px;
  border-left: 1px solid var(--line);
}
.coverage dt { font-weight: 600; }
.coverage dd {
  margin: 3px 0;
  font: 700 clamp(26px, 3vw, 36px)/1.2 system-ui;
  font-variant-numeric: tabular-nums;
}
.coverage button {
  color: var(--accent);
  background: transparent;
  border: none;
  padding: 3px 0;
  font-size: 13px;
}
.areas { margin-top: 16px; border-top: 1px solid var(--line); padding-top: 14px; }
.portal-coverage table { width: 100%; font-size: 13px; font-variant-numeric: tabular-nums; }
.portal-coverage th, .portal-coverage td {
  padding: 8px 6px;
  white-space: nowrap;
  text-align: right;
  border-bottom: 1px solid var(--line);
}
.portal-coverage th:first-child { text-align: left; }
.portal-coverage summary, .areas summary { cursor: pointer; font-weight: 600; }
.areas .scanlog button {
  display: flex;
  justify-content: space-between;
  width: 100%;
  text-align: left;
  padding: 10px 4px;
  border-bottom: 1px solid var(--line);
}
.coverage button:hover { text-decoration: underline; }
.pin-summary {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 12px;
  font-size: 13px;
}
.pin-summary .bar { width: 100%; border-radius: 6px; overflow: hidden; }
@media (max-width: 640px) {
  .coverage dl { grid-template-columns: 1fr; gap: 10px; }
  .coverage dl > div {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
  }
  .coverage dl > div + div { border: none; border-top: 1px solid var(--line); padding: 10px 0 0; }
  .coverage dd { grid-area: 1 / 2 / 3 / 3; }
  .coverage button { justify-self: start; }
}
.trends summary { cursor: pointer; padding: 8px 0; }
.trend {
  display: flex;
  gap: 6px 16px;
  flex-wrap: wrap;
  padding: 10px 0;
  border-top: 1px solid var(--line);
}
.trend b { flex: 1 1 160px; }
.trend span { flex-basis: 246px; }

details {
  margin-top: 16px;
}
.scanlog {
  max-height: 450px;
  overflow: auto;
}
.scan {
  margin: 8px 0;
  padding: 10px;
  background: var(--color-bg-elevated);
  border-radius: 8px;
  font-size: 13px;
}
.stat {
  width: 100%;
  text-align: left;
  margin-top: 8px;
}
.bar {
  display: flex;
  height: 7px;
  margin: 6px 0;
  background: var(--line);
}
i {
  background: var(--accent);
}
i + i {
  background: #f7988f;
}
</style>
