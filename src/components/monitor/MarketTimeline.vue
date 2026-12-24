<script setup lang="ts">
import { tr, regionalLocale } from '@/language'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import SnapshotNote from './SnapshotNote.vue'
import { linePath, markerPaths, metrics, snapshotFor, summarize, timeline, type Interval, type Metric, type TimelineRow } from './marketTimeline'

const props = defineProps<{ rows: TimelineRow[]; previous?: TimelineRow[]; sale: boolean; showHistory: boolean }>()
const emit = defineEmits<{ day: [day: string]; event: [day: string, kind: string] }>()
const intervals: Interval[] = ['Daily', 'Weekly', 'Monthly']
const interval = ref<Interval>('Daily')
const hidden = ref(new Set<Metric>())
const groups = computed(() => timeline(props.rows, interval.value, props.previous))
const selected = ref(0)
const hover = ref<number>()
const cursor = computed(() => hover.value ?? selected.value)
const active = computed(() => groups.value[cursor.value])
const selection = computed(() => groups.value[selected.value])
watch([() => props.rows, interval, () => groups.value.length], () => {
  selected.value = groups.value.reduce((last, group, index) =>
    group.current.some(row => row.completed) ? index : last, 0)
  hover.value = undefined
}, { immediate: true })

const root = ref<HTMLElement>()
const width = ref(360)
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    if (entry) width.value = Math.max(1, entry.contentRect.width - 80)
  })
  observer.observe(root.value!)
})
onUnmounted(() => observer?.disconnect())

const number = computed(() => new Intl.NumberFormat(regionalLocale.value, { maximumFractionDigits: 2 }))
const format = (value: number | null, metric: Metric) =>
  value === null ? tr('No data') : (metric === 'median' ? '€' : '') + number.value.format(value)
function dates(rows: TimelineRow[]) {
  if (!rows.length) return tr('No comparison data')
  return rows.length === 1 ? rows[0]!.day : `${rows[0]!.day} – ${rows[rows.length - 1]!.day}`
}
function open(row: TimelineRow, key: Metric) {
  if (row[key] === null) return
  if (key === 'median' || key === 'active') emit('day', row.day)
  else emit('event', row.day, key)
}

const panels = computed<{ title: string; keys: Metric[] }[]>(() => [
  { title: props.sale ? tr('Sale price (€/m²)') : tr('Monthly rent (€/m²)'), keys: ['median'] },
  { title: tr('Inventory'), keys: ['active'] },
  { title: tr('Movement'), keys: ['new', 'withdrawn', 'relisted', 'cut', 'increase'] },
].slice(props.showHistory ? 0 : 2) as { title: string; keys: Metric[] }[])
const comparing = computed(() => !!props.previous?.length)
const periods = computed(() => comparing.value ? ['current', 'previous'] as const : ['current'] as const)
const x = (index: number) => (index + 0.5) * width.value / groups.value.length
const charts = computed(() => panels.value.map(({ title, keys }) => {
  const series = periods.value.flatMap(period => keys.filter(key => !hidden.value.has(key)).map(key => ({
    key, period, color: metrics[key].color,
    values: groups.value.map(group => summarize(group[period], key, group.current.length)),
  })))
  const values = series.flatMap(s => s.values.map(p => p.value)).filter(v => v !== null)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const base = keys.length > 1 || !values.length ? 0 : Math.max(0, Math.floor(min - (max - min) * 0.1))
  const top = base + Math.max(2, Math.ceil((max - base) / 2) * 2)
  const lines = series.map(s => {
    const points = s.values.map((p, index) => ({
      ...p, x: x(index), y: p.value === null ? null : 128 - (p.value - base) * 116 / (top - base),
    }))
    return { ...s, points, path: linePath(points), markers: markerPaths(points) }
  })
  return { title, keys, lines, ticks: [top, (top + base) / 2, base], hasData: !!values.length }
}))

function inspect(event: MouseEvent, chart: typeof charts.value[number], click = false) {
  const box = (event.currentTarget as SVGSVGElement).getBoundingClientRect()
  const index = Math.max(0, Math.min(groups.value.length - 1,
    Math.floor((event.clientX - box.left) / box.width * groups.value.length)))
  hover.value = index
  if (!click) return
  selected.value = index
  if (interval.value !== 'Daily') return
  const y = event.clientY - box.top
  const hits = chart.lines.filter(line => {
    const point = line.points[index]
    return point && point.y !== null && Math.abs(point.y - y) <= 10
  })
  // Overlapping observations can be opened individually in the readout.
  const hit = hits.length === 1 && hits[0]
  const row = hit && groups.value[index]?.[hit.period][0]
  if (hit && row) open(row, hit.key)
}
</script>

<template>
  <section ref="root" class="timeline" :aria-label="tr('Market timeline')">
    <div class="controls">
      <button v-for="unit in intervals" :key="unit" type="button" :aria-pressed="interval === unit"
        @click="interval = unit">{{ tr(unit) }}</button>
    </div>
    <template v-if="active && selection">
      <p>{{ tr('Gaps indicate missing observations. Hover to preview, select a date to inspect.') }}
        <template v-if="interval !== 'Daily'">{{ tr('Last available daily price and inventory; totals for movement. Hollow points show partial coverage.') }}</template>
        <template v-if="comparing">{{ tr('Dashed lines compare the same days from the start of the previous period.') }}</template>
      </p>
      <article v-for="chart in charts" :key="chart.title" :aria-label="chart.title">
        <div class="controls">
          <h3>{{ chart.title }}</h3>
          <button v-for="key in chart.keys" :key="key" type="button" :aria-pressed="!hidden.has(key)"
            @click="hidden.has(key) ? hidden.delete(key) : hidden.add(key)">
            <i :style="{ background: metrics[key].color }" />{{ tr(metrics[key].label) }}
          </button>
        </div>
        <template v-if="chart.hasData">
          <div class="plot" aria-hidden="true">
            <div class="axis"><span v-for="tick in chart.ticks" :key="tick">{{ number.format(tick) }}</span></div>
            <svg height="140" width="100%" @mousemove="inspect($event, chart)"
              @mouseleave="hover = undefined" @click="inspect($event, chart, true)">
              <path v-for="y in [12,70,128]" :key="y" :d="`M0,${y}h${width}`" stroke="var(--line)" />
              <path :d="`M${x(cursor)},0v140`" stroke="currentColor" opacity=".55" />
              <g v-for="line in chart.lines" :key="line.period + line.key" :stroke="line.color"
                :opacity="line.period === 'previous' ? .7 : 1">
                <path :d="line.path" fill="none" stroke-width="2" :stroke-dasharray="line.period === 'previous' ? '5 4' : undefined"/>
                <path :d="line.markers.solid" :fill="line.color" stroke-width="1.5" />
                <path v-if="line.markers.hollow" :d="line.markers.hollow" fill="var(--panel)" stroke-width="1.5" />
                <circle v-if="line.points[cursor]?.y != null" :cx="x(cursor)" :cy="line.points[cursor]?.y ?? undefined"
                  r="4" :fill="line.points[cursor]?.partial ? 'var(--panel)' : line.color" stroke-width="1.5" />
              </g>
            </svg>
          </div>
          <div class="ends" aria-hidden="true">
            <span>{{ groups[0]?.current[0]?.day }}</span>
            <span v-if="groups.length > 1">{{ groups.at(-1)?.current.at(-1)?.day }}</span>
          </div>
        </template>
        <p v-else>{{ chart.lines.length ? tr('No observations in this period.') : tr('Select a series to display.') }}</p>
        <template v-if="chart.lines.length">
          <div v-for="period in periods" :key="period" class="readout">
            <b>{{ period === 'previous' ? tr('Previous · ') : '' }}{{ dates(active[period]) }}</b>
            <template v-for="line in chart.lines" :key="line.period + line.key">
              <button v-if="line.period === period && line.values[cursor]" type="button"
                :disabled="interval !== 'Daily' || line.values[cursor].value === null"
                :style="{ color: line.color }" @click="open(active[period][0]!, line.key)">
                {{ tr(metrics[line.key].label) }}: {{ format(line.values[cursor].value, line.key) }}
                <template v-if="line.values[cursor].partial && line.values[cursor].value !== null"> {{ tr('(partial)') }}</template>
              </button>
            </template>
            <SnapshotNote v-if="showHistory" class="evidence" :row="snapshotFor(active[period], chart.keys[0]!)"
              :show-day="interval !== 'Daily'" />
          </div>
        </template>
      </article>
      <label class="picker">{{ tr('Inspect') }} {{ dates(selection.current) }}
        <input v-model.number="selected" type="range" min="0" :max="groups.length - 1"
          :disabled="groups.length === 1" :aria-valuetext="dates(selection.current)" @input="hover = undefined" />
      </label>
      <div v-for="period in periods" :key="period" class="observations">
        <h3>{{ period === 'previous' ? tr('Previous period') : tr('Daily observations') }}</h3>
        <div v-for="row in selection[period]" :key="row.day" class="readout">
          <b>{{ row.day }} · {{ row.completed }} {{ tr('scans') }}</b>
          <span v-if="row.activity === 'partial'">{{ tr('Partial coverage') }}</span>
          <span v-if="row.activity === 'baseline'">{{ tr('Initial scans only') }}</span>
          <SnapshotNote v-if="showHistory" :row="row" class="evidence" />
          <template v-for="(metric, key) in metrics" :key="key">
            <button v-if="!hidden.has(key) && (showHistory || (key !== 'median' && key !== 'active'))" type="button" :disabled="row[key] === null"
              :aria-label="`${row.day}, ${tr(metric.label)}: ${format(row[key], key)}`" @click="open(row, key)">
              {{ tr(metric.label) }}: {{ format(row[key], key) }}
            </button>
          </template>
        </div>
      </div>
    </template>
    <p v-else>{{ tr('No observations in this period.') }}</p>
  </section>
</template>

<style scoped>
.timeline { min-width: 0; font-size: 13px; font-variant-numeric: tabular-nums; background:var(--panel); padding:16px; border:1px solid var(--line); border-radius:12px; }
.timeline article, .picker, .observations { display: block; border-top: 1px solid var(--line); padding: 14px 0; }
.timeline h3 { font-size: 15px; font-weight: 650; margin-right: auto; }
.controls, .readout, .ends { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.timeline button, .controls label { min-height: 34px; cursor: pointer; }
.controls button { border: 1px solid var(--line); border-radius: 8px; padding: 4px 10px; }
.controls button[aria-pressed=true] { background: var(--hover); border-color: currentColor; }
.controls label { display: flex; gap: 6px; align-items: center; }
.controls i { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; }
.timeline input { accent-color: var(--accent); }
.timeline :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.timeline p, .ends, .axis { color: var(--color-muted-light); }
.timeline p { margin: 10px 0; }
.plot { display: grid; grid-template-columns: 72px minmax(0, 1fr); gap: 8px; margin-top: 10px; }
.plot svg { overflow: visible; cursor: crosshair; }
.axis, .ends { justify-content: space-between; font-size: 12px; }
.axis { display: flex; flex-direction: column; text-align: right; line-height: 24px; }
.ends { margin: 0 0 6px 80px; }
.evidence { flex-basis: 100%; color: var(--color-muted-light); }
.readout button:enabled { text-decoration: underline; text-underline-offset: 3px; }
.readout button:disabled { cursor: auto; opacity: 1; background: transparent; padding: 2px; border: 0; }
.picker input { display: block; width: 100%; height: 32px; }
.observations { max-height: 280px; overflow: auto; }
.observations .readout { padding: 6px 0; border-bottom: 1px solid var(--line); }
</style>
