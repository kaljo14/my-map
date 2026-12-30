<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { wording as w } from '@/composables/businessEvidence'
import { loadGraph, previewRoute, diagram, alongRoute, routeUrl, type Graph, type Gap } from './fieldRoutes'
import type { Profile } from './plan'
import type { Approach } from './field'
import type { TradingPlace, TradingSelection } from './tradingHours'

const props = defineProps<{ approach: Approach; trading?: TradingSelection; profile?: Profile; time?: string }>()
const graph = shallowRef<Graph>()
const error = ref(false)
const shopsError = ref(false)
const tradingTools = shallowRef<typeof import('./tradingHours')>()
const places = shallowRef<TradingPlace[]>()
async function load() {
  error.value = false
  try {
    graph.value = await loadGraph()
  } catch {
    error.value = true
  }
}
async function loadShops() {
  shopsError.value = false
  try {
    const tools = await import('./tradingHours')
    places.value = await tools.loadTradingPlaces()
    tradingTools.value = tools
  } catch {
    shopsError.value = true
  }
}
onMounted(() => {
  void load()
})
const result = computed(() => {
  const a = props.approach
  return graph.value ? previewRoute(graph.value, { lat: a.fromLat, lng: a.fromLng }, a) : undefined
})
const route = computed(() => (typeof result.value === 'object' ? result.value : undefined))
const map = computed(() => route.value && diagram(route.value))
watch(
  () => !!route.value && !!(props.trading || props.profile),
  (enabled) => {
    if (enabled && !places.value) void loadShops()
  },
)
const selection = computed(
  () => props.trading ?? (props.profile ? tradingTools.value?.tradingDefaults(props.profile, props.time) : undefined),
)

const gaps: Record<Gap, readonly [string, string]> = {
  bounds: ['Outside the mapped area. Walk and record this approach.', 'Извън обхвата. Проверете подхода на място.'],
  snap: [
    'A mapped link is missing within 35 m of an endpoint. Check the exact entrance.',
    'Липсва връзка до 35 м от едната точка. Проверете точния вход.',
  ],
  disconnected: [
    'No mapped connection found within 3 km. Check barriers and missing paths.',
    'Не е намерена връзка до 3 км. Проверете преградите и липсващите пътеки.',
  ],
  far: ['Choose a start within 2 km of the door.', 'Изберете начало до 2 км от входа.'],
  same: [
    'Both points meet the same map node. Inspect the final steps on site.',
    'Двете точки са при един и същ възел. Проверете последните метри на място.',
  ],
}
const marks = computed(() => {
  const p = route.value?.path ?? []
  return [
    p.some((a) => a.steps) && w('Steps', 'Стълби'),
    p.some((a) => a.barrier) && w('Barrier or gate', 'Преграда или врата'),
    p.some((a) => a.street) && w('Street centreline · verify pavement', 'Ос на улица · проверете тротоара'),
  ]
    .filter(Boolean)
    .join(' · ')
})
const hits = computed(() => (route.value && places.value ? alongRoute(route.value.path, places.value) : []))
const nearby = computed(() => {
  const tools = tradingTools.value,
    s = selection.value
  if (!tools || !s) return []
  return hits.value
    .filter(({ place }) => tools.tradingRole(place, s) !== 'ignore' && place.category !== 'subway')
    .slice(0, 8)
    .map((hit) => {
      const role = tools.tradingRole(hit.place, s)
      const status = tools.evaluateHours(hit.place, s.date, s.time)
      return {
        ...hit,
        name: hit.place.name || w(...tools.tradingLabels[hit.place.category]),
        kind:
          role === 'anchor'
            ? w('Anchor', 'Привличащ обект')
            : role === 'substitute'
              ? w('Substitute', 'Алтернатива')
              : role === 'both'
                ? w('Both roles', 'И двете роли')
                : w('Competitor', 'Конкурент'),
        status:
          status === 'open'
            ? w('Listed open', 'Работи по график')
            : status === 'closed'
              ? w('Listed closed', 'Затворено по график')
              : w('Hours unclear', 'Неясно работно време'),
      }
    })
})
</script>
<template>
  <div class="field-route">
    <div v-if="error" role="alert">
      {{ w('Network unavailable.', 'Мрежата е недостъпна.') }}
      <button type="button" @click="load">{{ w('Retry', 'Нов опит') }}</button>
    </div>
    <p v-else-if="typeof result === 'string'" role="status">{{ w(...gaps[result]) }}</p>
    <template v-else-if="route && map">
      <div class="metrics">
        <span
          ><b>≈ {{ Math.round(route.length) }} {{ w('m', 'м') }}</b> {{ w('mapped path', 'по мрежата') }}</span
        >
        <span>{{ Math.round(route.direct) }} {{ w('m direct', 'м по права линия') }}</span>
      </div>
      <svg
        viewBox="0 0 320 160"
        role="img"
        :aria-label="w('Approach A to entrance B, north up', 'Подход от А до вход Б, северът е отгоре')"
      >
        <path v-for="i in 7" :key="i" :d="'M' + i * 40 + ' 0v160'" stroke="#ffffff0f" />
        <path v-for="i in 3" :key="'y' + i" :d="'M0 ' + i * 40 + 'h320'" stroke="#ffffff0f" />
        <path d="M302 26v-14m-5 5 5-6 5 6" fill="none" stroke="#dededc" stroke-width="1.5" />
        <text x="302" y="39" text-anchor="middle" fill="#dededc" font-size="10">N</text>
        <polyline
          :points="map.path"
          fill="none"
          stroke="#5dd3b8"
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="3.5"
        />
        <polyline
          v-for="(seg, i) in [map.before, map.after]"
          :key="'s' + i"
          :points="seg"
          fill="none"
          stroke="#eee5da"
          stroke-width="2"
          stroke-dasharray="3 3"
        />
        <circle
          v-for="(p, i) in map.crossings"
          :key="'x' + i"
          :cx="p.x"
          :cy="p.y"
          r="4"
          fill="#ffb466"
          stroke="#282522"
          stroke-width="1.5"
        />
        <g v-for="(p, i) in [map.start, map.end]" :key="'p' + i" :transform="'translate(' + p.x + ' ' + p.y + ')'">
          <circle r="10" :fill="i ? '#fbf0dd' : '#5dd3b8'" stroke="#141819" stroke-width="1.5" />
          <text y="4" text-anchor="middle" fill="#141819" font-weight="700" font-size="12">
            {{ i ? w('B', 'Б') : 'A' }}
          </text>
        </g>
      </svg>
      <small
        >{{ w('A · Start → B · Door', 'A · Начало → Б · Вход') }} · <span class="mark">●</span>
        {{ w('Mapped crossing nodes', 'Възли за пресичане') }} {{ map.crossings.length }}</small
      >
      <small
        >{{ w('Unverified gaps at A / B', 'Непроверени връзки при А / Б') }} · {{ Math.ceil(route.fromGap) }} /
        {{ Math.ceil(route.toGap) }} {{ w('m', 'м') }}</small
      >
      <small v-if="marks" class="mark">{{ marks }}</small>
      <small>{{
        w(
          'Illustrative path. Inspect crossings, detours and pavement access on foot.',
          'Примерен маршрут. Проверете пресичанията, обходите и тротоарите на място.',
        )
      }}</small>
      <details v-if="trading || profile" class="encounters">
        <summary>
          {{ w('Nearby along the approach', 'Обекти по подхода') }}
          <template v-if="selection"> · {{ selection.date }} {{ selection.time }}</template>
        </summary>
        <div v-if="shopsError" role="alert">
          {{ w('Places unavailable.', 'Липсват данни за обектите.') }}
          <button type="button" @click="loadShops">{{ w('Retry', 'Нов опит') }}</button>
        </div>
        <template v-else-if="places">
          <small>{{
            w(
              'First 8 relevant points within 20 m of the mapped path, measured along it from A. Check entrances, side of street and actual hours.',
              'Първите 8 подходящи обекта до 20 м от пътя, подредени по него от А. Проверете входовете, страната и работното време.',
            )
          }}</small>
          <div v-for="h in nearby" :key="h.place.id" class="hit">
            <a :href="'https://www.openstreetmap.org/node/' + h.place.id" target="_blank" rel="noopener noreferrer"
              >{{ h.name }} ↗</a
            >
            <small>{{ Math.round(h.along) }} {{ w('m', 'м') }} · {{ h.kind }} · {{ h.status }}</small>
          </div>
          <small v-if="!nearby.length">{{
            w('No matching point in this snapshot. Verify on site.', 'Няма съвпадение в извадката. Проверете на място.')
          }}</small>
        </template>
        <small v-else>{{ w('Checking nearby places…', 'Проверка на обектите…') }}</small>
      </details>
    </template>
    <p v-else role="status">{{ w('Loading walking network…', 'Зареждане на пешеходната мрежа…') }}</p>
    <small class="credit">
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer"
        >© OpenStreetMap · ODbL</a
      >
      · <a :href="routeUrl" download>{{ w('Network', 'Мрежа') }} · 26.12.2026 ↓</a>
    </small>
  </div>
</template>
<style scoped>
.field-route {
  margin: 10px 0;
  overflow-wrap: anywhere;
  line-height: 1.55;
}
.metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  align-items: baseline;
  font-variant-numeric: tabular-nums;
}
.metrics b {
  font-size: 18px;
}
svg {
  display: block;
  width: 100%;
  max-height: 225px;
  margin: 9px 0;
  border-radius: 9px;
  background: #141a1d;
}
small {
  font-size: 12px;
  display: block;
  margin: 4px 0;
  line-height: 1.45;
}
svg text {
  font-family: system-ui;
}
.mark {
  color: var(--accent, #f9bc7a);
}
.credit {
  font-size: 11px;
  margin-top: 8px;
}
a {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
}
summary {
  cursor: pointer;
  font-weight: 600;
  line-height: 1.5;
}
.encounters,
.hit {
  border-top: 1px solid #8885;
  margin-top: 9px;
  padding-top: 8px;
}
</style>
