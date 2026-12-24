<script setup lang="ts">
import { regionalLocale, tr } from '@/language'
import { snapshotFields } from '@/api/analytics'
import SnapshotNote from './SnapshotNote.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { fetchHistory, type HistoricalRate } from '@/api/monitor'
import { portalName, type Portal } from '@/api/adresLocations'
import { linePath, markerPaths } from './marketTimeline'

const props = defineProps<{
  names: string[]; source?: Portal; query: URLSearchParams; sale: boolean
}>()
const colors = ['#94bdff', '#64dfbe', '#ff938c', '#ffc071', '#bba5ff']
const series = shallowRef<{ name: string; rows: HistoricalRate[] }[]>([])
const state = ref<'idle' | 'loading' | 'failed' | 'ready'>('idle')
const pages = ref(0)
const metric = ref<'median' | 'active'>('median')
const index = ref(0)
let request: AbortController | undefined
function reset() {
  request?.abort()
  state.value = 'idle'
  pages.value = 0
  series.value = []
}
watch(() => [props.names, props.source, props.query, props.sale], reset)
onBeforeUnmount(reset)
async function load() {
  reset()
  state.value = 'loading'
  const controller = request = new AbortController()
  const { signal } = controller
  const result = []
  try {
    // Queue districts so a comparison doesn't consume every listings slot.
    for (const name of props.names) {
      const params = new URLSearchParams(props.query)
      params.set('district', name)
      const rows = await fetchHistory(props.sale, params, signal, { onPage: () => pages.value++ })
      signal.throwIfAborted()
      result.push({ name, rows })
    }
    series.value = result
    index.value = Math.max(0, dates.value.length - 1)
    state.value = 'ready'
  } catch {
    if (!controller.signal.aborted) state.value = 'failed'
  }
}
const dates = computed(() => [...new Set(series.value.flatMap(s => s.rows.map(row => row.day)))].sort())
const snapshots = computed(() => series.value.map(s => {
  const byDay = new Map(s.rows.map(row => [row.day, row]))
  return dates.value.map(day => snapshotFields(byDay.get(day)))
}))
const values = computed(() => snapshots.value.map(rows => rows.map(row => row[metric.value])))
const hasData = computed(() => values.value.some(row => row.some(v => v != null)))
const peak = computed(() => Math.max(1, ...values.value.flat().filter(n => n != null)))
const x = (i: number) => 12 + i * 576 / Math.max(1, dates.value.length - 1)
const lines = computed(() => values.value.map(row => {
  const points = row.map((n, i) => ({x: x(i), y: n == null ? null : 145 - n * 130 / peak.value, partial: false}))
  return { path: linePath(points), markers: markerPaths(points).solid, points }
}))
</script>
<template>
  <div class="history">
    <button v-if="state !== 'ready'" :disabled="state === 'loading'" @click="load">
      {{ state === 'loading' ? tr('Loading…') : state === 'failed' ? tr('Retry comparison') : tr('Compare historical snapshots') }} · {{ source ? portalName(source) : tr('All portals') }}
      <span v-if="state === 'loading' && pages"> · {{ tr('Pages loaded') }} {{ pages }}</span>
    </button>
    <template v-else>
      <label>{{ source ? portalName(source) : tr('All portals') }} ·
        <AppSelect v-model="metric" :aria-label="tr('Historical metric')"
          :options="[{ value: 'median', label: tr('Median ') + (sale ? tr('€/m²') : tr('€/m²/month')) }, { value: 'active', label: tr('Active listings') }]" />
      </label>
      <p v-if="!hasData">{{ tr('No usable snapshots for this selection.') }}</p>
      <template v-if="dates.length">
        <svg v-if="hasData" viewBox="0 0 600 155" aria-hidden="true">
          <path d="M12,145H588" stroke="var(--line)" />
          <path :d="`M${x(index)},0v145`" stroke="currentColor" opacity=".4"/>
          <g v-for="(line,i) in lines" :key="i" :stroke="colors[i]">
            <path :d="line.path" fill="none" stroke-width="2"/>
            <path :d="line.markers" :fill="colors[i]" />
            <circle v-if="line.points[index]?.y != null" :cx="x(index)" :cy="line.points[index]?.y ?? undefined" r="4" :fill="colors[i]" />
          </g>
        </svg>
        <label>{{ tr('Inspect') }} {{ dates[index] }}
          <template v-if="hasData"> {{ tr('· scale 0–') }}{{ peak.toLocaleString(regionalLocale) }}</template>
          <input type="range" min="0" :max="dates.length - 1" v-model.number="index" :aria-valuetext="dates[index]" />
        </label>
        <p v-for="(s,i) in series" :key="s.name">
          <b :style="{color:colors[i]}">{{ s.name }}</b> · {{ values[i]?.[index]?.toLocaleString(regionalLocale) ?? tr('No data') }}
          <br><SnapshotNote :row="snapshots[i]?.[index]" />
        </p>
      </template>
    </template>
  </div>
</template>
<style scoped>
.history { margin:12px 0; font-size:14px; }
svg { width:100%; max-height:260px; }
input { display:block; width:100%; }
</style>
