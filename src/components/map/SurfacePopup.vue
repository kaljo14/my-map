<script setup lang="ts">
import { computed } from 'vue'
import { businessSelector } from '@/businessSelector'
import { lang } from '@/language'
import {
  colors,
  directions,
  hourLabel,
  modeName,
  nameOf,
  type Pattern,
  type SurfaceDay,
} from '@/composables/surfaceService'
import type { SurfaceDetail } from '@/composables/useTransitStops'
import { useLayerStore } from '@/stores/layerStore'

const props = defineProps<{ detail: SurfaceDetail; day: SurfaceDay }>()
const store = useLayerStore()
const transit = store.transitStops
const bg = computed(() => lang.value === 'bg')
const stop = computed(() => (props.detail.platform ? props.day.stops[props.detail.platform] : undefined))
const search = computed(() => businessSelector && stop.value ? store.commercialSearch.at(stop.value.point) : undefined)
const trips = computed(() => (props.detail.platform ? transit.hourlyTrips?.get(props.detail.platform) : undefined))
const routes = computed(() => directions(props.detail.patterns, props.detail.platform))
const stale = computed(() => props.day.service_date !== transit.today || transit.failed)
function name(id: string) {
  return nameOf(props.day.stops[id]!, lang.value)
}
function endpoint(p: Pattern) {
  const end = p.stops.at(-1)!
  if (!props.detail.platform) return name(p.stops[0]!) + ' → ' + name(end)
  if (end === props.detail.platform && p.stops.indexOf(end) === p.stops.length - 1)
    return (bg.value ? 'Крайна спирка от ' : 'Terminus from ') + name(p.stops[0]!)
  return '→ ' + name(end)
}
</script>

<template>
  <Teleport :to="detail.target">
    <article class="surface-card">
      <header v-if="stop">
        <small>{{ modeName(stop.mode, lang) }} · {{ bg ? 'Спирка' : 'Stop' }} {{ stop.code || detail.platform }}</small>
        <strong>{{ nameOf(stop, lang) }}</strong>
        <span v-if="!bg && stop.en && stop.en !== stop.name" lang="bg">{{ stop.name }}</span>
      </header>
      <header v-else>
        <strong>{{ bg ? 'Линии по този участък' : 'Routes on this segment' }}</strong>
      </header>
      <p :class="{ warning: stale }">
        {{ stale ? (bg ? 'Последно разписание' : 'Last known schedule') : bg ? 'Разписание' : 'Scheduled service' }}
        · {{ day.service_date }}
        <a href="https://www.sofiatraffic.bg/bg/info-center/gtfs-danni" target="_blank" rel="noopener noreferrer"
          >ЦГМ / Столична община GTFS ↗</a
        >
      </p>
      <button v-if="search" class="commercial-search" type="button" @click="search.open">{{ search.label }}</button>
      <section v-if="businessSelector && trips != null && transit.serviceHour !== null" class="pickup-count">
        <strong>{{ trips }} · {{ bg ? 'Курсове с качване' : 'Scheduled pickups' }}</strong>
        {{ hourLabel(transit.serviceHour) }} · {{ bg ? 'София' : 'Sofia time' }}
        <small v-if="transit.selectedRoute">{{ bg ? 'Само избраната линия' : 'Selected route only' }}</small>
        <small v-if="transit.serviceHour >= 24">{{ bg ? '(+1) Следващия ден' : '(+1) Following day' }}</small>
      </section>
      <small v-if="businessSelector && transit.hourlyTrips">{{
        bg ? 'Линии за целия ден' : 'Routes for the full day'
      }}</small>
      <button v-for="(p, index) in routes" :key="index" class="direction" @click="transit.chooseRoute(p.route)">
        <b :style="{ backgroundColor: colors[p.mode] }">{{ p.number }}</b>
        <span>
          <small v-if="!stop">{{ modeName(p.mode, lang) }}</small>
          {{ endpoint(p) }}
          <small>{{ bg ? 'Покажи линията и спирките' : 'Show route and stops' }}</small>
        </span>
      </button>
      <button v-if="transit.selectedRoute" class="reset" @click="transit.chooseRoute('')">
        {{ bg ? 'Всички линии' : 'All routes' }}
      </button>
      <template v-if="stop?.transfers?.length">
        <h4>
          {{ bg ? 'Прекачвания наблизо · минимум' : 'Nearby transfers · minimum time' }}
        </h4>
        <button
          v-for="transfer in stop.transfers"
          :key="transfer.to"
          class="transfer"
          @click="transit.viewStop(transfer.to)"
        >
          {{ modeName(day.stops[transfer.to]!.mode, lang) }}
          {{ day.stops[transfer.to]!.code || transfer.to }} ·
          {{ name(transfer.to) }}
          <small>{{ Math.ceil(transfer.seconds / 60) }} {{ bg ? 'мин' : 'min' }}</small>
        </button>
      </template>
    </article>
  </Teleport>
</template>

<style>
.maplibregl-popup.surface-popup {
  z-index: 12 !important;
}
.surface-popup .maplibregl-popup-content {
  color-scheme: light;
  color: #172033;
  background: white;
  padding: 14px 14px 10px;
  border-radius: 12px;
  box-shadow: 0 4px 20px #0e1e3633;
}
.surface-popup .maplibregl-popup-close-button {
  color: #354156;
  font:
    22px/1 system-ui,
    sans-serif;
  width: 40px;
  height: 40px;
  padding: 0;
}
</style>

<style scoped>
.surface-card {
  font:
    14px/1.35 system-ui,
    sans-serif;
  color: #172033;
  max-height: var(--surface-height, 42dvh);
  overflow-y: auto;
  overflow-wrap: anywhere;
}
header {
  padding-right: 22px;
}
strong {
  display: block;
  font-size: 17px;
}
small,
header span,
p {
  display: block;
  font-size: 12px;
  color: #48566a;
}
p {
  margin: 6px 0;
}
.warning {
  color: #944002;
  font-weight: 600;
}
.pickup-count {
  background: #e7f2ff;
  padding: 8px 10px;
  margin-bottom: 8px;
  border-radius: 8px;
  color: #174e85;
}
a {
  color: #1758b6;
  white-space: nowrap;
}
button {
  cursor: pointer;
  text-align: left;
  width: 100%;
  background: white;
  border: none;
  color: #172033;
  font: inherit;
  border-top: 1px solid #dee4ee;
  padding: 8px 3px;
  display: flex;
  gap: 8px;
  align-items: center;
  min-height: 44px;
}
button:focus-visible {
  outline-offset: -2px;
}
button:hover {
  background: #eff5ff;
}
b {
  border-radius: 6px;
  padding: 4px 6px;
  font-size: 13px;
  color: #fff;
  flex-shrink: 0;
}
h4 {
  font-size: 13px;
  margin: 10px 0 4px;
}
.transfer,
.reset {
  font-size: 13px;
  color: #1758b6;
  justify-content: space-between;
}
.transfer small {
  white-space: nowrap;
}
</style>
