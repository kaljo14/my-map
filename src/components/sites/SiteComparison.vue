<script setup lang="ts">
import { kinds, say } from '@/composables/intelligence'
import { computed, ref, shallowRef, watch } from 'vue'
import { sofiaDate } from '@/api/adresLocations'
import { lang, regionalLocale, tr } from '@/language'
import { hourLabel } from '@/composables/surfaceService'
import { evidenceOptions, nearbyCategories } from '../monitor/shopSite'
import AppSelect from '../ui/AppSelect.vue'
import { amount, fit, recurring, type SiteRow } from './site'
import {
  comparisonCsv,
  fetchAnalysis,
  fetchRates,
  parkingLabel,
  spatialRows,
  rateGaps,
  reasonLabel,
  rentalOptions,
  roleOptions,
  vatLabel,
  type Analysis,
  type Rate,
  type Roles,
} from './comparison'

const props = defineProps<{ rows: SiteRow[] }>()
const roles = ref<Roles>(Object.fromEntries(nearbyCategories.map((c) => [c.id, 'context'])))
const rental = ref<Record<string, string>>({})
const options = computed(() => props.rows.map(rentalOptions))
const keys = computed(() =>
  props.rows.map((row, i) => {
    const available = options.value[i]!
    if (available.length < 2) return available[0]?.value ?? ''
    return available.find((o) => o.value === rental.value[row.id])?.value ?? 'choose'
  }),
)
const report = shallowRef<Analysis>()
const rates = shallowRef<Rate[]>()
const failed = ref(false)
const refresh = ref(0)
const pinned = computed(() => spatialRows(props.rows))
const selection = computed(() => JSON.stringify(props.rows.map((r) => [r.id, r.revision, r.data.location.point])))
const columns = computed(() => props.rows.map((_, i) => report.value?.sites.find(s => s.index === i + 1)))
watch(
  [selection, refresh],
  async (_, __, clean) => {
    const request = new AbortController()
    clean(() => request.abort())
    report.value = undefined
    failed.value = false
    if (!pinned.value.length) return
    try {
      const result = await fetchAnalysis(props.rows, AbortSignal.any([request.signal, AbortSignal.timeout(8000)]))
      if (!request.signal.aborted) report.value = result
    } catch {
      if (!request.signal.aborted) failed.value = true
    }
  },
  { immediate: true },
)
watch(
  [selection, () => JSON.stringify(keys.value), refresh],
  async (_, __, clean) => {
    const request = new AbortController()
    clean(() => request.abort())
    rates.value = undefined
    const result = await fetchRates(keys.value, AbortSignal.any([request.signal, AbortSignal.timeout(9000)]))
    if (!request.signal.aborted) rates.value = result
  },
  { immediate: true },
)
const sample = computed(() => report.value?.sites[0])
const hour = ref(8)
const hours = computed(() => sample.value?.transit.hourly?.map((_, value) => ({ value, label: hourLabel(value) })) ?? [])
watch(hours, (options) => {
  if (options.length && hour.value >= options.length) hour.value = 8
})
const categories = computed(() =>
  nearbyCategories.map((c, i) => ({
    ...c,
    groups: columns.value.map((site) => site?.categories[i]),
  })),
)
const results = {
  blocked: 'Required check failed',
  pending: 'Required checks pending',
  passed: 'Required checks passed',
  unset: 'No required checks',
}
const day = computed(
  () => new Intl.DateTimeFormat(regionalLocale.value, { timeZone: 'Europe/Sofia', dateStyle: 'medium' }),
)
function date(at?: string | null) {
  return at && Number.isFinite(Date.parse(at)) ? day.value.format(new Date(at)) : tr('Date unknown')
}
function range(from?: string | null, to?: string | null) {
  return date(from) === date(to) ? date(to) : date(from) + ' – ' + date(to)
}
function number(n: number) {
  return n.toLocaleString(regionalLocale.value, { maximumFractionDigits: 2 })
}
function euros(n: number | null) {
  return n === null ? '—' : '€' + number(n)
}
function download() {
  if (!report.value || !rates.value) return
  const csv = comparisonCsv(report.value, rates.value, roles.value)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  link.download = 'sofia-sites-' + report.value.analysed_at.slice(0, 10) + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
</script>

<template>
  <section class="site-comparison" :aria-label="tr('Site comparison')">
    <header>
      <div>
        <h2>{{ tr('Site comparison') }}</h2>
        <small v-if="report">{{ sofiaDate(report.analysed_at) }} · {{ tr('Sofia time') }}</small>
      </div>
    </header>
    <p v-if="failed" role="alert">
      {{ tr('Could not load the site analysis.') }}
      <button type="button" @click="refresh++">{{ tr('Retry') }}</button>
    </p>
    <p v-else-if="pinned.length && !report" role="status">{{ tr('Loading…') }}</p>
    <p v-if="pinned.length < rows.length">
      {{ lang==='bg'?'За обекти без маркер се показват само данните за имота и наема.':'Sites without a pin show property and rent details only.' }}
    </p>
      <p v-if="report">
        {{
          tr(
            '500 m straight-line radius. Set category roles for all sites. Expand a count for up to ten nearest records.',
          )
        }}
      </p>
      <div class="scroll" tabindex="0" role="region" :aria-label="tr('Site comparison')">
        <table :aria-label="tr('Site comparison')">
          <thead>
            <tr>
              <th scope="col">{{ tr('Candidate') }}</th>
              <th v-for="({ data, id }, i) in rows" :key="id" scope="col">
                <span class="index">{{ i + 1 }}</span
                >{{ data.name }}
                <small :class="{ warn: data.location.evidence === 'candidate' }">
                  {{
                    data.location.point ? tr(evidenceOptions.find((e) => e.value === data.location.evidence)?.label ?? 'Possible location') : tr('No pin')
                  }}
                </small>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{{ tr('Format fit') }}</th>
              <td v-for="{ data, id } in rows" :key="id" :class="fit(data.checks)">
                {{ tr(results[fit(data.checks)]) }}
              </td>
            </tr>
            <tr>
              <th scope="row">
                {{ tr('Rent + extras') }}<small>{{ tr('Monthly · saved costs') }}</small>
              </th>
              <td v-for="{ data, id } in rows" :key="id">
                <b>{{ euros(recurring(data.costs)) }}</b>
                <small v-if="data.costs.rent || data.costs.extras"
                  >{{ euros(amount(data.costs.rent)) }} + {{ euros(amount(data.costs.extras)) }} ·
                  {{ vatLabel(data.costs.vat) }}</small
                >
              </td>
            </tr>
            <tr>
              <th scope="row">
                {{ tr('Other monthly estimate') }}<small>{{ tr('Upfront costs') }}</small>
              </th>
              <td v-for="{ data, id } in rows" :key="id">
                {{ euros(amount(data.costs.estimate)) }}<small>{{ euros(amount(data.costs.upfront)) }}</small>
              </td>
            </tr>
            <tr>
              <th scope="row">
                {{ tr('Current shop ask') }}<small>{{ tr('District median') }} · {{ tr('€/m²/mo') }}</small>
              </th>
              <td v-if="!rates" :colspan="rows.length">{{ tr('Loading…') }}</td>
              <template v-else>
                <td v-for="(rate, i) in rates" :key="rows[i]!.id">
                  <AppSelect
                    v-if="options[i]!.length > 1"
                    :model-value="keys[i] === 'choose' ? undefined : keys[i]"
                    :aria-label="tr('Choose a rental') + ' · ' + rows[i]!.data.name"
                    :placeholder="tr('Choose a rental')"
                    :options="options[i]!"
                    @update:model-value="rental[rows[i]!.id] = $event"
                  />
                  <template v-if="typeof rate === 'string'">
                    <small v-if="rate !== 'choose'">{{ tr(rateGaps[rate]) }}</small>
                  </template>
                  <template v-else>
                    <b>{{ euros(rate.rate) }}</b> · {{ vatLabel(rate.vat) }}
                    <small
                      >{{ tr('District median') }} ·
                      {{ rate.median == null ? tr('Small sample') : euros(rate.median) }}</small
                    >
                    <small
                      >{{ rate.district }} · {{ rate.area }} {{ tr('m² ±') }}20% · {{ rate.sample }}
                      {{ tr('comparable offers') }}</small
                    >
                    <small v-if="rate.latest">{{ range(rate.oldest, rate.latest) }}</small>
                  </template>
                </td>
              </template>
            </tr>
            <template v-if="sample && report">
            <tr v-for="category in categories" :key="category.id">
              <th scope="row">
                {{ tr(category.label) }}
                <AppSelect
                  v-model="roles[category.id]"
                  :options="roleOptions"
                  :aria-label="tr('Category role') + ' · ' + tr(category.label)"
                />
              </th>
              <td v-for="(group, i) in category.groups" :key="i">
                <span v-if="!group">—</span>
                <details v-else-if="group.businesses.length">
                  <summary>
                    <b>{{ group.count }}</b> · {{ group.businesses[0]!.metres }} {{ tr('m') }}
                  </summary>
                  <ol>
                    <li v-for="b in group.businesses" :key="b.id">
                      {{ b.name }}<small>{{ b.metres }} {{ tr('m') }} · {{ date(b.seen) }}</small>
                    </li>
                  </ol>
                </details>
                <span v-else>{{ group.count ?? tr('No data') }}</span>
              </td>
            </tr>
            <tr v-if="sample.destinations">
              <th scope="row">
                {{ lang === 'bg' ? 'Площи на обекти' : 'Destination footprints' }}
                <small>© OpenStreetMap · {{sample.destinations.vintage}}</small>
                <small>{{lang==='bg'?'До 10 по разстояние до площта. Частични данни, без проверка на бизнеса.':'Nearest 10 by distance to area. Partial mapping, business status unverified.'}}</small>
              </th>
              <td v-for="(d, index) in columns.map(s=>s?.destinations)" :key="index">
                <span v-if="!columns[index]">—</span>
                <details v-else-if="d?.areas.length">
                  <summary><b>{{d.count}}</b> · {{d.areas[0]!.metres}} {{tr('m')}}</summary>
                  <ol>
                    <li v-for="a in d.areas" :key="a.id">
                      <a :href="'https://www.openstreetmap.org/'+a.id" target="_blank" rel="noopener">{{a.name||say(kinds[a.kind],lang)}} ↗</a>
                      <small>{{say(kinds[a.kind],lang)}} · {{a.metres}} {{tr('m')}}</small>
                    </li>
                  </ol>
                </details>
                <span v-else-if="d?.reason==='partial_coverage'">{{lang==='bg'?'Непълно покритие':'Incomplete coverage'}}</span>
                <span v-else>{{d?.count??tr('No data')}}</span>
              </td>
            </tr>
            <tr>
              <th scope="row">
                {{ tr('Estimated residents') }}<small>{{ tr('Grid coverage') }}</small>
              </th>
              <td v-for="(p, index) in columns.map(s=>s?.population)" :key="index">
                <b>{{ !p ? '—' : p.estimate == null ? reasonLabel(p) : '≈ ' + number(p.estimate) }}</b>
                <small v-if="p?.coverage_pct != null"
                  >{{ number(p.coverage_pct) }}% · {{ tr('Cells') }} {{ p.cells }}</small
                >
              </td>
            </tr>
            <tr>
              <th scope="row">{{ tr('Transit platforms') }}<small>GTFS</small></th>
              <td v-for="(t, index) in columns.map(s=>s?.transit)" :key="index">
                <span v-if="!t">—</span>
                <details v-else-if="t.stops.length">
                  <summary>
                    <b>{{ t.count }}</b> · {{ t.stops[0]!.metres }} {{ tr('m') }}
                  </summary>
                  <ol>
                    <li v-for="stop in t.stops" :key="stop.id">
                      {{ stop.name }}<small>{{ stop.metres }} {{ tr('m') }}</small>
                    </li>
                  </ol>
                </details>
                <span v-else>{{ t.count ?? tr('No data') }}</span>
              </td>
            </tr>
            <tr v-if="hours.length">
              <th scope="row">
                {{ lang === 'bg' ? 'Курсове по разписание' : 'Scheduled trips' }}
                <AppSelect v-model="hour" :options="hours" :aria-label="tr('Sofia time')" />
                <small>{{ sample.transit.service_date }} · {{ tr('Sofia time') }}</small>
              </th>
              <td v-for="(t, index) in columns.map(s=>s?.transit)" :key="index">
                <span v-if="!t">—</span>
                <template v-else-if="t.hourly?.[hour]">
                  <b>{{ t.hourly[hour]!.trips }}</b>
                  <small>{{ lang === 'bg' ? 'Линии' : 'Routes' }} · {{ t.hourly[hour]!.routes }}</small>
                </template>
                <span v-else>{{ tr('No data') }}</span>
              </td>
            </tr>
            <tr>
              <th scope="row">{{ tr('Parking at pin') }}<small>{{ sample.parking.vintage }}</small></th>
              <td v-for="(s, index) in columns" :key="index">{{ s ? parkingLabel(s.parking) : '—' }}</td>
            </tr>
            </template>
          </tbody>
        </table>
      </div>
      <template v-if="sample && report">
      <p>
        {{
          tr(
            'Possible pins need verification. Zero means no nearby match in the sample. Overlapping circles may count the same people and places.',
          )
        }}
      </p>
      <details class="sources">
        <summary>{{ tr('Sources, dates and coverage') }}</summary>
        <p>
          {{
            tr(
              'Lonctus · operational business records in Sofia and its boundary buffer. Verify current trading status.',
            )
          }}
        </p>
        <ul>
          <li v-for="(c, i) in sample.categories" :key="c.category">
            {{ tr(nearbyCategories[i]!.label) }} · {{ number(c.records) }} · {{ range(c.oldest, c.latest) }}
          </li>
        </ul>
        <p v-if="sample.destinations">
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors · ODbL 1.0</a>
          · {{ sample.destinations.vintage }} · {{ number(sample.destinations.records) }}
          {{ lang === 'bg' ? 'площи в извадката. Броим всяко очертание в радиуса веднъж. Входът може да е извън него.' : 'areas in this extract. Each footprint touching the circle counts once. Its entrance can be farther away.' }}
        </p>
        <p>
          <a href="https://sofiatraffic.bg/en/info-center/gtfs-danni" target="_blank" rel="noopener noreferrer">ЦГМ / Столична община GTFS</a>
          · <a href="https://www.sofia.bg/en/transport-data" target="_blank" rel="noopener noreferrer">{{ lang === 'bg' ? 'Условия на общината' : 'Municipal terms' }}</a>
          · {{ number(sample.transit.records) }} · {{ range(sample.transit.feed_start, sample.transit.feed_end) }}.
          {{ (lang==='bg'?'Наземен транспорт по разписание':'Scheduled surface platforms') + ' · ' + (sample.transit.service_date || tr('No data')) }}
        </p>
        <p v-if="hours.length">
          {{ lang === 'bg'
            ? 'Отчитаме всеки курс и всяка линия веднъж за часа при редовно качване до 500 м. Изключваме крайните спирки. (+1) означава следващия ден.'
            : 'Each trip and route counts once per hour across all ordinary pickup stops within 500 m. Final calls are excluded. (+1) means the following day.' }}
        </p>
        <p>
          {{
            lang==='bg'?'Евростат · Преброяване 2021 · приблизителна оценка по площ. © ЕС 2026':'Eurostat · 2021 census · area weighted assuming even density. © EU 2026'
          }}
        </p>
        <p>{{ lang==='bg'?'ЦГМ · действащи зони. Проверете знаците на място.':'UMC · current zones only. Check local signs.' }}</p>
        <small v-if="sample.parking.records != null"
          >{{ tr('Labelled zone polygons') }} · {{ sample.parking.records }}</small
        >
        <p>
          {{
            tr(
              'Monitor · current shop rents. The district median needs ten comparable ads with the same VAT label and area within 20%. Saved costs stay separate.',
            )
          }}
        </p>
      </details>
      <footer>
        <button type="button" :disabled="!rates" @click="download">{{ tr('Download dated CSV') }}</button>
        <button type="button" @click="refresh++">{{ tr('Refresh') }}</button>
      </footer>
      <small v-if="pinned.length < rows.length">{{ lang==='bg'?'CSV съдържа само обектите с маркер и запазва номерата им.':'CSV includes only pinned sites, with their original numbers.' }}</small>
      <small>{{
        tr(
          'CSV includes numbered sites, nearby records, roles and market rates. Names and distances of nearby places may reveal locations. Private notes, costs and pins are excluded.',
        )
      }}</small>
    </template>
    <button v-else-if="!pinned.length" type="button" @click="refresh++">{{ tr('Refresh') }}</button>
  </section>
</template>

<style scoped>
.site-comparison {
  color: var(--color-text);
  width: 100%;
  min-width: 0;
  font-size: 14px;
  line-height: 1.45;
}
header,
footer {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.site-comparison header {
  justify-content: space-between;
  background: none;
  padding: 0;
  gap: 8px;
}
h2 {
  font-size: 18px;
  margin: 0;
}
footer {
  margin: 12px 0 6px;
}
button {
  min-height: 40px;
  padding: 8px 12px;
  color: inherit;
  border: 1px solid #55483f;
  background: #28221e;
}
button:hover {
  border-color: #ffad8b;
}
footer button:first-child {
  background: #ffad8b;
  color: #211c19;
  font-weight: 650;
}
button:disabled {
  opacity: 0.5;
}
p,
small,
ul {
  color: var(--color-muted-light);
  font-size: 13px;
  font-weight: 400;
}
p {
  margin: 10px 0;
}
small {
  display: block;
  font-size: 12px;
  margin-top: 3px;
}
.scroll {
  overflow: auto;
  max-height: min(75dvh, 920px);
  border: 1px solid #49433f;
  border-radius: 12px;
}
table {
  width: 100%;
  table-layout: fixed;
  border-spacing: 0;
  font-variant-numeric: tabular-nums;
}
th,
td {
  width: clamp(160px, 14vw, 220px);
  text-align: left;
  overflow-wrap: anywhere;
  padding: 10px;
  border-bottom: 1px solid #ffffff15;
}
th:first-child {
  width: clamp(126px, 20vw, 174px);
  position: sticky;
  left: 0;
  background: #24211f;
  z-index: 1;
}
thead th {
  position: sticky;
  top: 0;
  background: #312923;
  z-index: 2;
  vertical-align: top;
}
thead th:first-child {
  z-index: 3;
}
tbody th {
  font-weight: 550;
  font-size: 13px;
}
tbody tr:nth-child(even) td {
  background: #ffffff04;
}
.index {
  display: inline-block;
  text-align: center;
  font-size: 12px;
  width: 21px;
  line-height: 21px;
  border-radius: 50%;
  margin-right: 6px;
  color: #221c18;
  background: #ffad8b;
}
.warn,
.pending {
  color: #efc480;
}
.blocked {
  color: #ffa697;
}
.passed {
  color: #80d2b7;
}
.site-comparison details summary {
  color: #ffb396;
  cursor: pointer;
  padding: 8px 0;
}
ol,
ul {
  margin: 0;
  padding: 0 0 0 20px;
}
ol li {
  padding: 5px 0;
  font-size: 13px;
}
.sources {
  border-block: 1px solid #ffffff21;
  padding: 3px 0;
}
:deep(.app-select) {
  margin-top: 5px;
  width: 100%;
}
:deep(.app-select .select-trigger) {
  gap: 3px;
  padding: 6px;
  font-size: 12px;
}
@media (max-width: 510px) {
  th,
  td {
    padding: 7px;
  }
  button,
  summary {
    min-height: 44px;
  }
}
</style>
