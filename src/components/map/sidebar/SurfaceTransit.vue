<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue'
import { useRoute } from 'vue-router'
import { businessSelector } from '@/businessSelector'
import { lang } from '@/language'
import { useLayerStore } from '@/stores/layerStore'
import { colors, hourLabel, modeName, nameOf, parseServiceHour, TRANSIT_TYPES } from '@/composables/surfaceService'
import SidebarSection from '../SidebarSection.vue'
import SurfacePopup from '../SurfacePopup.vue'
import ToggleRow from '../../ui/ToggleRow.vue'

const store = useLayerStore()
const transit = store.transitStops
const bg = computed(() => lang.value === 'bg')
const selected = computed(() => transit.selection)
const stale = computed(() => transit.day?.service_date !== transit.today || transit.failed)
const open = String(useRoute().query.layers ?? '')
  .split(',')
  .some((id) => ['TransitStops', 'SurfaceLines'].includes(id))
watch(
  () => store.mapInstance,
  (map) => transit.attach(map),
  { immediate: true, flush: 'sync' },
)
onBeforeUnmount(() => transit.attach(null))

function select(event: Event) {
  transit.chooseRoute((event.target as HTMLSelectElement).value)
}
function chooseHour(event: Event) {
  transit.chooseHour(parseServiceHour((event.target as HTMLSelectElement).value))
}
</script>

<template>
  <SidebarSection :title="bg ? 'Наземен транспорт' : 'Surface transport'" :default-open="open" icon="directions_bus">
    <ToggleRow
      variant="sidebar"
      :label="bg ? 'Спирки' : 'Transit stops'"
      :model-value="transit.showTransitStops"
      @toggle="store.toggleTransitStops()"
    >
      <template #icon><span class="material-symbols-outlined">directions_bus</span></template>
    </ToggleRow>
    <ToggleRow
      variant="sidebar"
      :label="bg ? 'Автобуси, трамваи и тролейбуси' : 'Bus, tram and trolleybus routes'"
      :model-value="transit.showSurfaceLines"
      @toggle="transit.toggleSurfaceLines(store.mapInstance)"
    >
      <template #icon><span class="material-symbols-outlined">route</span></template>
    </ToggleRow>
    <section v-if="transit.visible" class="transit-filters">
      <div class="modes">
        <button
          v-for="mode in TRANSIT_TYPES"
          :key="mode"
          :aria-pressed="transit.activeTypes.includes(mode)"
          @click="store.toggleTransitType(mode)"
        >
          <i :style="{ background: colors[mode] }"></i>{{ modeName(mode, lang) }}
        </button>
      </div>
      <p v-if="transit.loading && !transit.day" role="status">
        {{ bg ? 'Зареждане…' : 'Loading schedule…' }}
      </p>
      <p v-if="transit.failed" role="alert">
        {{ bg ? 'Разписанието не се обнови.' : 'Schedule refresh failed.' }}
        <button :disabled="transit.loading" @click="transit.load()">
          {{ bg ? 'Опитай пак' : 'Retry' }}
        </button>
      </p>
      <template v-if="transit.day && selected">
        <label v-if="selected.routes.length">
          {{ bg ? 'Линия' : 'Route' }}
          <select :value="transit.selectedRoute" @change="select">
            <option value="">
              {{ bg ? 'Всички линии' : 'All routes' }} ·
              {{ selected.routes.length }}
            </option>
            <option v-for="p in selected.routes" :key="p.route" :value="p.route">
              {{ modeName(p.mode, lang) }} {{ p.number }}
            </option>
          </select>
        </label>
        <template v-if="businessSelector">
          <label v-if="transit.hours && !stale">
            {{ bg ? 'Час в София' : 'Sofia time' }}
            <select :value="transit.hourlyTrips ? transit.serviceHour : ''" @change="chooseHour">
              <option value="">{{ bg ? 'Цял ден' : 'All day' }}</option>
              <option v-for="h in transit.hours" :key="h" :value="h - 1">
                {{ hourLabel(h - 1) }}
              </option>
            </select>
          </label>
          <p v-if="transit.hourlyTrips && transit.showTransitStops" role="status">
            <strong>{{ transit.serving }} / {{ selected.platforms.size }}</strong>
            {{
              bg
                ? 'спирки с отпътуване. Числата показват курсовете за часа. Сиво означава нула.'
                : 'stops with pickups. Numbers show scheduled trips in the hour. Grey means zero.'
            }}
            <template v-if="transit.showSurfaceLines">
              {{ bg ? 'Маршрутите са за целия ден.' : 'Routes cover the full day.' }}
            </template>
            <template v-if="(transit.serviceHour ?? 0) >= 24">
              {{ bg ? '(+1) е следващият ден.' : '(+1) is the following day.' }}
            </template>
          </p>
          <p v-else-if="transit.hourlyTrips">
            <button @click="transit.chooseHour(transit.serviceHour)">
              {{ bg ? 'Покажи курсовете по спирки' : 'Show pickups at stops' }}
            </button>
          </p>
          <p v-else-if="!transit.hours || transit.serviceHour !== null" class="warning">
            {{ bg ? 'Липсват данни за часа. Показваме целия ден.' : 'Hourly data unavailable. Showing the full day.' }}
          </p>
        </template>
        <p v-if="!transit.activeTypes.length" role="status">
          {{ bg ? 'Изберете вид транспорт.' : 'Choose a mode of transport.' }}
        </p>
        <p v-else-if="!selected.visible.length" role="status">
          {{ bg ? 'Няма такава линия в разписанието.' : 'No matching route in this schedule.' }}
          <button @click="transit.chooseRoute('')">
            {{ bg ? 'Всички линии' : 'All routes' }}
          </button>
        </p>
        <template v-else-if="transit.selectedRoute">
          <details v-for="(pattern, index) in selected.visible" :key="index">
            <summary>
              {{ nameOf(transit.day.stops[pattern.stops[0]!]!, lang) }} →
              {{ nameOf(transit.day.stops[pattern.stops.at(-1)!]!, lang) }} ·
              {{ pattern.stops.length }}
            </summary>
            <button v-for="(id, seq) in pattern.stops" :key="seq" class="stop" @click="transit.viewStop(id)">
              {{ seq + 1 }} · {{ nameOf(transit.day.stops[id]!, lang) }}
            </button>
          </details>
        </template>
        <p :class="{ warning: stale }">
          {{ stale ? (bg ? 'Старо разписание' : 'Outdated schedule') : bg ? 'Разписание' : 'Scheduled service' }}
          · {{ transit.day.service_date }} ·
          <a href="https://www.sofiatraffic.bg/bg/info-center/gtfs-danni" target="_blank" rel="noopener noreferrer"
            >ЦГМ / Столична община GTFS ↗</a
          >
          ·
          <a href="https://www.sofia.bg/en/transport-data" target="_blank" rel="noopener noreferrer">
            {{ bg ? 'Условия на общината' : 'Municipal terms' }}
          </a>
          <template v-if="businessSelector && transit.hourlyTrips">
            ·
            {{
              bg
                ? 'Броим всеки курс веднъж на спирка без крайната и без качване по заявка.'
                : 'One count per trip per stop. Final calls and request-only pickups are excluded.'
            }}
          </template>
        </p>
      </template>
    </section>
  </SidebarSection>
  <SurfacePopup v-if="transit.detail && transit.day" :detail="transit.detail" :day="transit.day" />
</template>

<style scoped>
.transit-filters {
  padding: 4px 10px 12px;
  color: #edeef3;
  font-size: 13px;
}
.modes {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
button,
select {
  font: inherit;
  background: #ffffff0b;
  color: inherit;
  border: 1px solid #ffffff36;
  border-radius: 8px;
  padding: 6px;
  cursor: pointer;
}
button {
  display: inline-flex;
  gap: 5px;
  align-items: center;
}
button[aria-pressed='true'] {
  border-color: #ffbc9890;
  color: white;
  background: #ffbc9814;
}
button[aria-pressed='false'] {
  color: #b6b7c1;
}
button[aria-pressed='false'] i {
  opacity: 0.3;
}
i {
  width: 10px;
  height: 10px;
  border: 1px solid #ffffff88;
  border-radius: 3px;
}
label {
  margin-top: 10px;
  display: flex;
  align-items: center;
  gap: 10px;
}
select {
  background: #232329;
  flex: 1;
  min-width: 0;
  color-scheme: dark;
}
details {
  margin-top: 8px;
}
summary {
  line-height: 1.4;
  padding-block: 4px;
  cursor: pointer;
}
.stop {
  width: 100%;
  text-align: left;
  margin-bottom: 3px;
}
p {
  line-height: 1.5;
  color: #c4c6ce;
  margin: 8px 0 2px;
}
a,
.warning,
[role='alert'] {
  color: #ffbc98;
}
@media (pointer: coarse), (max-width: 767px) {
  button,
  select,
  summary {
    min-height: 44px;
  }
}
</style>
