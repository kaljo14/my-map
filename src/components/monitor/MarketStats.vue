<script setup lang="ts">
import { tr, regionalLocale } from '@/language'
import { computed, defineAsyncComponent, ref } from 'vue'
import { useMarketHistory } from './useMarketHistory'
import { useMarketTrends } from './useMarketTrends'
import MarketDistribution from './MarketDistribution.vue'
import SnapshotNote from './SnapshotNote.vue'
import type { Portal } from '@/api/adresLocations'
import { portalName, sofiaDate } from '@/api/adresLocations'
import { neighborhoodCoverage } from '@/api/marketAreas'
import { boundaryNames } from '@/api/listingDistricts'
import { type MarketPage } from '@/api/monitor'

import { analyticsCsv, analyticsRows, observedTotal, type AnalyticsActivity, type AnalyticsRange, type Movement } from '@/api/analytics'

const MarketTimeline = defineAsyncComponent(() => import('./MarketTimeline.vue'))
const NeighborhoodAnalytics = defineAsyncComponent(() => import('./NeighborhoodAnalytics.vue'))
const props = defineProps<{
  market: MarketPage
  sale: boolean
  oblast?: boolean
  portalCount: number
  range?: AnalyticsRange
  previous?: AnalyticsActivity
  priorRange?: AnalyticsRange
  historyQuery?: URLSearchParams
  priorHistoryQuery?: URLSearchParams
  comparing: boolean
  comparisonFailed: boolean
}>()
const compare = defineModel<boolean>('compare')
defineEmits<{
  inventory: []; map: []; area: [name: string]; day: [day: string]; district: [name: string]
  event: [day: string, kind: string]; activity: [kind: string, settlement?: string]
  offer: [id: string]; category: [name: string]
}>()

const coverage = computed(() => props.market.listing_coverage)
const number = computed(() => new Intl.NumberFormat(regionalLocale.value))
const percent = computed(() => new Intl.NumberFormat(regionalLocale.value, { style: 'percent', maximumFractionDigits: 1 }))

const historyPortalCount = () => props.market.coverage?.length ?? 0
const { rows: history, status, pages, reload } = useMarketHistory(
  () => props.market.coverage ? props.historyQuery : undefined, () => props.sale, () => props.market, historyPortalCount)
const { rows: priorHistory, status: priorStatus, pages: priorPages, reload: reloadPrior } = useMarketHistory(
  () => props.priorHistoryQuery, () => props.sale, () => props.previous, historyPortalCount)
const { open: trendsOpen, rows: trends, status: trendsStatus, reload: reloadTrends } = useMarketTrends(props)
const qualityOpen = ref(false)
const source = computed(() => (props.historyQuery?.get('source') || undefined) as Portal | undefined)
const days = computed(() => analyticsRows(props.market, props.range, history.value, status.value, props.portalCount))
const priorDays = computed(() => props.previous && props.priorRange
  ? analyticsRows(props.previous, props.priorRange, priorHistory.value, priorStatus.value, props.portalCount) : undefined)
const observed = computed(() => days.value.filter(d => d.completed))
const comparable = computed(() => {
  const previous = priorDays.value
  return previous?.length && previous.length === days.value.length &&
    previous.every((row, i) => row.completed && !row.baselines && !days.value[i]?.baselines &&
      row.portals === props.portalCount && row.portals === days.value[i]?.portals)
})
const movementLabels: Record<Movement, string> = {
  new: 'First seen', withdrawn: 'Withdrawn', cut: 'Price cuts', increase: 'Price rises', relisted: 'Relisted',
}
const cards = computed(() => (Object.keys(movementLabels) as Movement[]).map(key => {
  const current = observedTotal(days.value, key)
  const prior = priorDays.value ? observedTotal(priorDays.value, key) : null
  const delta = comparable.value && current != null && prior != null ? current - prior : null
  return { key, title: tr(movementLabels[key]), current, prior, delta }
}))
function download() {
  const file = new Blob(['\ufeff', analyticsCsv(days.value, props.sale, source.value ?? tr('All portals'))], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  const market = props.oblast ? 'oblast-houses' : props.sale ? tr('sales') : tr('rentals')
  a.download = `sofia-${market}-${days.value[0]?.day}-${days.value.at(-1)?.day}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
const scans = computed(() => props.market.scans)
const peakScan = computed(() => Math.max(1, ...scans.value.map((s) => s.total ?? 0)))
const districts = computed(() => props.market.districts ?? [])
const settlements = computed(() => districts.value.filter(d => d.cuts)
  .sort((a, b) => (b.cuts ?? 0) - (a.cuts ?? 0)))
const byArea = computed(() => neighborhoodCoverage(districts.value, boundaryNames))
const gapLabels = {
  missing: 'Missing a completed scan on one or both dates.',
  single: 'Choose two different dates to compare prices.',
  sparse: 'Incomplete listing snapshots. This portal is excluded.',
  scope: 'Collection coverage changed between these dates.',
  unsupported: 'Historical pin, drawn area and watch filters are unavailable.',
}
const pricing = computed(() => props.market.pricing)
const format = (n?: number | null) => n == null ? '—' : number.value.format(n)
const active = computed(() => coverage.value?.active ?? pricing.value?.offers)
const unit = computed(() => props.sale ? tr('€/m²') : tr('€/m²/month'))
const busiest = computed(() => districts.value.filter(d => d.n >= 10 && d.median != null)
  .sort((a,b) => b.count - a.count)[0])
</script>
<template>
  <div class="analytics">
    <div class="toolbar">
      <h2>{{ tr('Market overview') }}</h2>
      <label v-if="range"><input v-model="compare" type="checkbox" /> {{ tr('Compare previous period') }}</label>
      <button type="button" :disabled="!days.length || status === 'loading' || status === 'failed'" @click="download">{{ tr('Export daily CSV ↓') }}</button>
    </div>
    <div class="snapshot" :class="{ expanded: pricing?.total_n != null }">
      <button @click="$emit('inventory')">
        {{ tr('Active listings ↗') }}
        <b>{{ format(active) }}</b>
        <small>{{ tr('Latest inventory · All dates') }}</small>
      </button>
      <button @click="$emit('inventory')">
        {{ pricing?.median != null ? tr('Median') : tr('Middle 50%') }} · {{ tr(unit) }} ↗
        <b v-if="pricing?.median != null">{{ format(pricing.median) }}</b>
        <b v-else>{{ format(pricing?.low) }} – {{ format(pricing?.high) }}</b>
        <small>{{ format(pricing?.priced) }} {{ tr('priced · VAT may vary') }}</small>
      </button>
      <button v-if="pricing?.total_n != null" @click="$emit('inventory')">
        {{ sale ? tr('Median asking price') : tr('Median monthly rent') }} ↗
        <b>{{ pricing.total_median == null ? '—' : '€' + format(pricing.total_median) }}</b>
        <small>{{ format(pricing.total_n) }} {{ tr('fixed EUR asks') }}</small>
      </button>
      <button @click="$emit('inventory')">
        {{ tr('Median observed span ↗') }}
        <b>{{ pricing?.span === 0 ? tr('Under 1 day') : `${format(pricing?.span)} ${tr('days')}` }}</b>
        <small>{{ tr('First to last observation, including gaps') }}</small>
      </button>
    </div>
    <div class="toolbar">
      <h2>{{ tr('Market activity') }}</h2>
      <small>{{ days[0]?.day }} – {{ days.at(-1)?.day }} · {{ tr(oblast ? 'Sofia Oblast' : 'Sofia') }} · {{ observed.length }} {{ tr('of') }} {{ days.length }} {{ tr('days with scans') }}</small>
    </div>
    <p v-if="!observed.length" role="status">{{ tr('No completed scans for this period. Try a longer period or check portal coverage.') }}</p>
    <p v-else-if="days.some(day => day.activity !== 'observed')">{{ tr('Partial coverage. Counts include observed edits only. Blank dates lack comparable observations.') }}</p>
    <div class="movement">
      <button v-for="card in cards" :key="card.key" :disabled="card.current == null"
        @click="$emit('activity', card.key)">
        {{ card.title }} ↗
        <b>{{ format(card.current) }}</b>
        <small v-if="card.key === 'cut' && card.current != null && market.reduced_listings != null">
          {{ tr('Distinct listings') }} · {{ format(market.reduced_listings) }}
        </small>
        <small v-if="priorDays">{{ tr('Previous:') }} {{ format(card.prior) }}
          <template v-if="card.delta != null"> · {{ card.delta > 0 ? '+' : '' }}{{ format(card.delta) }}</template>
        </small>
      </button>
    </div>
    <small>{{ tr('Price edits count separately. Withdrawals do not confirm a transaction.') }}</small>
    <details v-if="market.reductions?.length">
      <summary>{{ tr('Largest price cuts ·') }} {{ market.reductions.length }} {{ tr('listings') }}</summary>
      <p>{{ tr('Largest single reduction for each listing in the selected period. Open a listing to review its history.') }}</p>
      <button v-for="r in market.reductions" :key="`${r.portal}:${r.external_id}`" class="stat"
        @click="$emit('offer', `${r.portal}:${r.external_id}`)">
        {{ format(r.largest) }}% · {{ r.neighborhood || tr(oblast ? 'Sofia Oblast' : 'Sofia') }} · {{ portalName(r.portal) }} #{{ r.external_id }}
        · {{ tr('Price cuts') }} {{ r.edits }} ↗
      </button>
    </details>
    <details v-if="oblast && settlements.length">
      <summary>{{ tr('Price cuts by settlement') }} · {{ tr('Active listings') }}</summary>
      <div class="scanlog">
        <button v-for="row in settlements" :key="row.name" class="stat trend" @click="$emit('activity', 'cut', row.name)">
          <b>{{ row.name }} ↗</b>
          {{ tr('Price cuts') }} · {{ format(row.cuts) }} · {{ tr('Active listings') }} · {{ format(row.count) }}
        </button>
      </div>
    </details>
    <p v-if="comparing" role="status">{{ tr('Loading previous period…') }}</p>
    <p v-else-if="comparisonFailed" role="alert">{{ tr('Comparison unavailable. Toggle comparison to retry.') }}</p>
    <p v-else-if="priorDays">{{ tr('Previous:') }} {{ priorDays[0]?.day }} – {{ priorDays.at(-1)?.day }} ·
      {{ priorDays.filter(d => d.completed).length }} {{ tr('days with scans.') }}
      <template v-if="!comparable">{{ tr('Differences hidden because coverage is incomplete or varies.') }}</template>
    </p>
    <div class="toolbar">
      <h2>{{ tr('History') }}</h2>
      <slot name="chart-filters" />
    </div>
    <small v-if="!market.coverage">{{ tr('Historical price and inventory data are unavailable on this API version. Activity is shown below.') }}</small>
    <p v-else-if="status === 'loading' || priorStatus === 'loading'">
      <span role="status">{{ tr('Loading portal snapshots…') }}</span>
      <span v-if="pages + priorPages"> · {{ tr('Pages loaded') }} {{ pages + priorPages }}</span>
    </p>
    <p v-else-if="status === 'failed' || priorStatus === 'failed'" role="alert">
      {{ tr('Some portal snapshots could not load.') }}
      <button @click="status === 'failed' ? reload() : reloadPrior()">{{ tr('Retry history') }}</button>
    </p>
    <small v-if="status === 'unsupported' || history.some(row => row.gap === 'unsupported')">{{ tr(gapLabels.unsupported) }}</small>
    <small v-else-if="status === 'empty' || (status === 'ready' && !history.some(row => !row.gap))" role="status">
      {{ tr('No days have complete price and inventory data for') }} {{ source ? portalName(source) : tr('all portals') }}{{ tr('. Try another portal or a longer period.') }}
    </small>
    <small v-else-if="status === 'ready'">
      <template v-if="source">{{ tr('Price and inventory use the last complete daily snapshot from') }} {{ portalName(source) }}.</template>
      <template v-else>{{ tr('Price and inventory combine each portal’s last complete daily scan. Days with incomplete coverage are blank.') }}</template>
      {{ tr('Counts include duplicate ads. Select a day to open its activity.') }}
    </small>
    <p v-if="history.some(row => row.reused) || priorHistory.some(row => row.reused)">
      {{ tr('A scan can reuse an earlier record when it sees the same ad again without changes. Each ad counts once per portal. The time shown is the latest scan across the selected portals.') }}
    </p>
    <MarketTimeline :rows="days" :previous="priorDays" :sale="sale" :show-history="!!market.coverage"
      @day="$emit('day', $event)" @event="(date, kind) => $emit('event', date, kind)" />
    <MarketDistribution v-if="market.histogram?.length || market.vat?.length" :market="market" :unit="unit" :fixed-type="oblast" @category="$emit('category', $event)" />
    <button v-if="!oblast && busiest" class="insight" @click="$emit('district', busiest.name)">
      {{ tr('Largest inventory among neighborhoods with at least 10 priced listings:') }} <b>{{ busiest.name }}</b> ·
      {{ format(busiest.count) }} {{ tr('active · median') }} {{ format(busiest.median) }} {{ tr(unit) }} ({{ format(busiest.n) }} {{ tr('priced) ↗') }}
    </button>
    <NeighborhoodAnalytics v-if="!oblast" :market="market" :sale="sale" :source="source"
      :history-query="status === 'empty' || status === 'unsupported' ? undefined : historyQuery"
      :has-activity="cards.some(c => c.current != null)" @district="$emit('district', $event)" />
    <details v-if="market.trends?.length || (!market.trends && market.coverage)"
      @toggle="trendsOpen = ($event.target as HTMLDetailsElement).open">
      <summary>{{ tr('Same-listing price changes by portal') }}</summary>
      <template v-if="trendsOpen">
        <p v-if="trendsStatus === 'loading'" role="status">{{ tr('Loading price changes…') }}</p>
        <p v-else-if="trendsStatus === 'stale'" role="status">{{ tr('New scans are available. Refresh analytics to see the latest price changes.') }}</p>
        <p v-else-if="trendsStatus === 'failed'" role="alert">
          {{ tr('Price changes could not load.') }} <button @click="reloadTrends">{{ tr('Retry') }}</button>
        </p>
        <p v-else-if="trends && !trends.length">{{ tr('No price changes available for these filters.') }}</p>
        <p>{{ tr('Median net change in fixed EUR asks, including unchanged ads. Cuts and rises count separate edits. Property filters apply to both snapshots. Each portal compares its last complete scans on the first and last Sofia dates.') }}</p>
        <details v-for="trend in trends" :key="trend.source">
          <summary>
            {{ portalName(trend.source) }} · {{ trend.first_day }} → {{ trend.last_day }} ·
            {{ trend.gap ? tr(gapLabels[trend.gap]) : `${trend.districts.length} ${tr(oblast ? 'comparable settlements' : 'comparable districts')}` }}
            <span v-if="trend.missing_days"> · {{ trend.missing_days }} {{ tr('days without scans') }}</span>
          </summary>
          <p v-if="trend.first_at && trend.last_at">{{ sofiaDate(trend.first_at) }} → {{ sofiaDate(trend.last_at) }} {{ tr('Sofia') }}</p>
          <p v-if="!trend.gap && !trend.districts.length">{{ tr('No eligible ads matched on both dates.') }}</p>
          <div v-if="!trend.gap && trend.districts.length" class="scanlog">
            <button v-for="d in trend.districts" :key="d.district" class="stat trend" @click="$emit('district', d.district)">
              <b>{{ d.district }} ↗</b>
              <strong>{{ d.median_net > 0 ? '+' : '' }}{{ d.median_net }}{{ tr('% net') }}</strong>
              <span>{{ d.sample }} {{ tr('matched ·') }} {{ d.cuts }} {{ tr('cuts ·') }} {{ d.rises }} {{ tr('rises') }}
                <template v-if="d.sample < 10"> {{ tr('· Small sample') }}</template>
              </span>
            </button>
          </div>
        </details>
      </template>
    </details>
    <details @toggle="qualityOpen = ($event.target as HTMLDetailsElement).open">
      <summary>{{ tr('Data quality & scan history ·') }} {{ scans.length }} {{ tr('recent scans') }}</summary>
      <template v-if="qualityOpen">
      <h3>{{ tr('Daily scan coverage') }}</h3>
      <p v-for="portal in market.coverage" :key="portal.source">
        {{ portalName(portal.source) }} · {{ portal.days }} {{ tr('days ·') }} {{ portal.completed }} {{ tr('completed ·') }} {{ portal.failed }} {{ tr('failed') }}
        <template v-if="portal.first_day"> · {{ portal.first_day }} – {{ portal.last_day }}</template>
      </p>
      <p>{{ tr('Each date opens its activity. Initial collections establish a baseline. No scan means the market was unobserved.') }}</p>
      <div class="calendar">
        <button v-for="row in days" :key="row.day" :disabled="!row.completed"
          :data-full="row.portals === portalCount" @click="$emit('day', row.day)">
          <b>{{ row.day }}</b>
          <span v-if="row.completed">{{ tr('Portals') }} {{ row.portals }}/{{ portalCount }} · {{ tr('Scans') }} {{ row.completed }}</span>
          <span v-else>{{ tr('No completed scan') }}</span>
          <span v-if="row.baselines">{{ row.baselines }} {{ tr('initial') }}</span>
          <SnapshotNote v-if="market.coverage" :row="row" />
        </button>
      </div>
      <p>{{ tr('Prices exclude ranges, starting prices and unknown areas.') }} {{ format((pricing?.offers ?? 0) - (pricing?.priced ?? 0)) }} {{ tr('active offers without a usable rate.') }}</p>
      <p v-if="!coverage">{{ tr('Pin coverage unavailable from this server.') }}</p>
  <section v-if="coverage" class="coverage" aria-labelledby="coverage-title">
    <h2 id="coverage-title">{{ sale ? tr('Sale') : tr('Rental') }} {{ tr('listing coverage') }}</h2>
    <p>{{ tr('All dates · Current property filters · Grouped duplicates count once') }}</p>
    <dl>
      <div>
        <dt>{{ tr('Listings scraped') }}</dt>
        <dd>{{ number.format(coverage.scraped) }}</dd>
        <small>{{ number.format(coverage.scraped - coverage.active) }} {{ tr('withdrawn') }}</small>
      </div>
      <div>
        <dt>{{ tr('Active now') }}</dt>
        <dd>{{ number.format(coverage.active) }}</dd>
        <button type="button" @click="$emit('inventory')">{{ tr('View inventory →') }}</button>
      </div>
      <div>
        <dt>{{ tr('Active with a saved pin') }}</dt>
        <dd>{{ number.format(coverage.pinned) }}</dd>
        <button v-if="!oblast" type="button" @click="$emit('map')">{{ tr('Open split view →') }}</button>
      </div>
    </dl>
    <div v-if="coverage.active" class="pin-summary">
      <span>{{ percent.format(coverage.pinned / coverage.active) }} {{ tr('of active listings have saved coordinates') }}</span>
      <span>{{ number.format(coverage.active - coverage.pinned) }} {{ tr('without a pin') }}</span>
      <div class="bar" aria-hidden="true">
        <i :style="{ width: (100 * coverage.pinned) / coverage.active + '%' }" />
      </div>
    </div>
    <p v-else>{{ tr('No active listings match these filters.') }}</p>
    <details v-if="market.portal_coverage?.length" class="portal-coverage">
      <summary>{{ tr('Pin coverage by portal') }}</summary>
      <p>{{ tr('The map hides implausible coordinates. Reviewed pins are included in saved pins.') }}</p>
      <div class="scanlog">
        <table>
          <thead><tr><th>{{ tr('Portal') }}</th><th>{{ tr('Active') }}</th><th>{{ tr('Saved pins') }}</th><th>{{ tr('Reviewed') }}</th><th>{{ tr('Coverage') }}</th></tr></thead>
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
    <div v-if="!oblast && coverage.active && byArea.total" class="areas">
      <b>{{ number.format(byArea.total) }} {{ tr('more listings match a neighborhood') }}</b>
      <p>
        {{ percent.format((coverage.pinned + byArea.total) / coverage.active) }} {{ tr('have a pin or a matching neighborhood.') }}
        {{ number.format(coverage.active - coverage.pinned - byArea.total) }} {{ tr('have neither.') }}
      </p>
      <details>
        <summary>{{ tr('Browse listings without pins by neighborhood (') }}{{ byArea.areas.length }})</summary>
        <p>{{ tr('Choose an area to see its boundary and listings. Individual addresses are unknown.') }}</p>
        <div class="scanlog">
          <button v-for="area in byArea.areas" :key="area.name" type="button" @click="$emit('area', area.name)">
            <span>{{ area.name }}</span><span>{{ number.format(area.count) }} →</span>
          </button>
        </div>
      </details>
    </div>
  </section>
      <details>
        <summary>{{ tr('Recent portal scans (') }}{{ scans.length }})</summary>
        <p>
            {{ tr('Source totals before property filters. Observed rows can differ from active listings. Missing dates have no observations.') }}
        </p>
        <p v-if="!scans.length">{{ tr('No scans in this period.') }}</p>
        <div class="scanlog">
          <div v-for="(s, i) in scans" :key="i" class="scan">
            <b>{{ portalName(s.source) }}</b> · {{ sofiaDate(s.at) }}
            <template v-if="s.status === 'complete' && s.total != null">
              <span class="bar"><i :style="{ width: (100 * s.total) / peakScan + '%' }"></i></span>
              {{ s.total }} {{ tr('observed ·') }} {{ s.unplaced ?? '—' }} {{ tr('without pins') }}
              <template v-if="s.baseline"> {{ tr('· Initial inventory') }}</template>
            </template>
            <b v-else> · {{ s.status }}</b>
          </div>
        </div>
      </details>
      </template>
    </details>
  </div>
</template>
<style scoped>
.analytics { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
.toolbar { display:flex; align-items:center; flex-wrap:wrap; gap:12px; font-size:14px; }
.toolbar h2 { margin-right:auto; font-size:19px; }
.snapshot, .movement { display:grid; gap:10px; grid-template-columns:repeat(3,minmax(0,1fr)); }
.movement { grid-template-columns:repeat(5,minmax(0,1fr)); }
@media(min-width:761px) { .snapshot.expanded {grid-template-columns:repeat(4,minmax(0,1fr));} }
.analytics :is(.snapshot,.movement) button {
  display:grid; gap:6px; padding:16px; text-align:left;
  background:var(--panel); border:1px solid var(--line); border-radius:12px;
}
.analytics button:hover:enabled { border-color:var(--accent); }
.analytics :is(.snapshot,.movement) b {
  font:700 clamp(20px,2vw,30px)/1.2 system-ui; font-variant-numeric:tabular-nums;
  letter-spacing:-.04em; overflow-wrap:anywhere;
}
.analytics small, .analytics p { color:var(--color-muted-light); font-size:13px; font-weight:450; }
.analytics > details, .analytics .insight { text-align:left; padding:12px 16px; background:var(--panel); border:1px solid var(--line); border-radius:12px; margin:0; }
.analytics summary { cursor:pointer; padding:6px 0; font-weight:600; }
.coverage { margin-bottom:20px; }
.calendar { display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:6px; max-height:310px; overflow:auto; margin:12px 0; }
.calendar button { display:grid; align-content:start; text-align:left; font-size:12px; padding:8px; border-radius:8px; border:1px solid var(--line); }
.calendar button:enabled { border-left:3px solid var(--accent); }
.calendar button[data-full=true] { border-left-color:#64dfbe; }
.calendar button:disabled { color:var(--color-muted-light); }
@media(max-width:760px) {
  .snapshot,.movement {grid-template-columns:repeat(2,minmax(0,1fr));}
  .snapshot:not(.expanded) button:last-child,.movement button:last-child {grid-column:1 / -1;}
  .analytics :is(.snapshot,.movement) button {padding:10px;}
}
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
