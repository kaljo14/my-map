<script setup lang="ts">
import { lang } from '@/language'
import { businessSelector } from '@/businessSelector'
import { trafficLegend, placeBands } from '@/composables/streetFootfall'
import { details, say, streetMeasures } from '@/composables/intelligence'
import { useLayerStore } from '@/stores/layerStore'
import { alternatives, closeCards } from '@/composables/mapHits'
import { retiredNotice } from '@/composables/layerCatalog'
import { askingPrices } from '@/composables/askingPrices'
import MainStreetKey from './MainStreetKey.vue'
const emit = defineEmits<{ prices: [] }>()
function prices() {
  askingPrices.visible = true
  retiredNotice.value = []
  emit('prices')
  requestAnimationFrame(() =>
    document.querySelector('.prices')?.scrollIntoView({ block: 'center' }),
  )
}
const store = useLayerStore()
const intelligence = store.intelligence
function streets() {
  if (!store.intelligence.enabled.has('StreetFootfall'))
    store.intelligence.toggle('StreetFootfall')
  retiredNotice.value = []
}
function census() {
  if (!store.reference.enabled.Census2021) store.reference.toggle('Census2021')
  retiredNotice.value = []
}
function select(open: () => void) {
  if (store.mapInstance) closeCards(store.mapInstance)
  open()
}
</script>
<template>
  <div class="notice-wrap">
    <div v-if="retiredNotice.length" class="notice" role="status">
      <span
        >{{
          lang === 'bg'
            ? 'Премахнати остарели слоеве'
            : 'Outdated layers removed'
        }}
        · {{ retiredNotice.length }}</span
      >
      <button
        v-if="
          businessSelector &&
          retiredNotice.some((k) =>
            [
              'UltimateFootTraffic',
              'FootTraffic',
              'PedestrianNetwork',
              'PedestrianSegmented',
            ].includes(k),
          )
        "
        @click="streets"
      >
        {{ lang === 'bg' ? 'Пешеходен поток' : 'Show pedestrian traffic' }}
      </button>
      <button v-if="retiredNotice.includes('PropertyPrices')" @click="prices">
        {{ lang === 'bg' ? 'Виж офертни цени' : 'Show asking prices' }}
      </button>
      <button
        v-if="
          ['PopulationGrid', 'SofiaPlanPopulation', 'CensusAddresses'].some(
            (k) => retiredNotice.includes(k),
          )
        "
        @click="census"
      >
        {{ lang === 'bg' ? 'Преброяване 2021' : '2021 census' }}
      </button>
      <button
        :aria-label="lang === 'bg' ? 'Затвори' : 'Dismiss'"
        @click="retiredNotice = []"
      >
        ×
      </button>
    </div>
    <div
      v-if="
        businessSelector &&
        !intelligence.referenceStreet &&
        !intelligence.streetCard &&
        store.intelligence.enabled.has('StreetFootfall') &&
        !store.intelligence.errors.has('StreetFootfall') &&
        store.reference.zoom >= details.StreetFootfall.zoom &&
        !alternatives.length &&
        !retiredNotice.length
      "
      class="street-key"
    >
      <span>{{
        say(streetMeasures[intelligence.options.streetBy], lang)
      }}</span>
      <template v-if="intelligence.options.streetBy === 'places'">
        <i
          v-for="band in placeBands"
          :key="band.min"
          :aria-label="band.range"
          :class="{ muted: band.min < intelligence.options.minPlaces }"
          :style="{ background: band.color }"
        ></i>
        <span>100+</span>
      </template>
      <template v-else>
        <i
          v-for="band in trafficLegend(intelligence.options.streetBy)"
          :key="band.min"
          :aria-label="say(band.title, lang)"
          :class="{ muted: band.max < intelligence.options.footfall }"
          :style="{ background: band.color }"
        ></i>
        <span>{{ lang === 'bg' ? 'Пик' : 'Peak' }}</span>
        <MainStreetKey compact />
      </template>
    </div>
    <div
      v-if="
        businessSelector &&
        intelligence.referenceStreet &&
        !intelligence.streetCard &&
        !alternatives.length &&
        !retiredNotice.length
      "
      class="notice comparing"
      role="status"
    >
      <button
        class="return"
        @click="
          store.mapInstance?.easeTo({
            center: intelligence.referenceStreet.center,
            zoom: Math.max(store.reference.zoom, 16),
          })
        "
      >
        A ·
        {{
          intelligence.referenceStreet.name ||
          (lang === 'bg' ? 'Улица без име' : 'Unnamed street')
        }}
        · {{ lang === 'bg' ? 'София' : 'Sofia' }}
        {{ intelligence.referenceStreet.score }}
      </button>
      <span>{{
        lang === 'bg' ? 'Докоснете друга улица' : 'Tap another street'
      }}</span>
      <button
        :aria-label="
          lang === 'bg' ? 'Изчистете сравнението' : 'Clear comparison'
        "
        @click="intelligence.compare()"
      >
        ×
      </button>
    </div>
    <div
      v-if="alternatives.length"
      class="notice choices"
      role="group"
      :aria-label="lang === 'bg' ? 'Още на това място' : 'Also here'"
    >
      <span>{{ lang === 'bg' ? 'Още тук' : 'Also here' }}</span>
      <button
        v-for="(item, i) in alternatives"
        :key="i"
        @click="select(item.open)"
      >
        {{ item.label }}
      </button>
      <button
        :aria-label="lang === 'bg' ? 'Затвори' : 'Dismiss'"
        @click="alternatives = []"
      >
        ×
      </button>
    </div>
  </div>
</template>
<style scoped>
.notice-wrap {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 20;
}
.shifted {
  left: min(400px, 38vw);
}
.street-key {
  position: absolute;
  bottom: 32px;
  left: 16px;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 8px;
  border-radius: 9px;
  color: #fff;
  background: #111318ee;
  font: 12px system-ui;
  box-shadow: 0 2px 6px #0002;
}
.shifted .street-key {
  display: none;
}
.street-key span {
  min-width: 0;
  padding: 0 4px;
}
.street-key .main-street-key {
  margin-left: 4px;
  padding-left: 10px;
  border-left: 1px solid #ffffff50;
}
.street-key i {
  width: 14px;
  height: 6px;
  border-radius: 1px;
}
.street-key i.muted {
  opacity: 0.25;
}
@media (max-width: 767px), (pointer: coarse) {
  .street-key {
    left: 10px;
    bottom: auto;
    top: 64px;
  }
}
@media (max-width: 420px) {
  .street-key:has(.main-street-key) {
    display: grid;
    grid-template-columns: auto repeat(6, 14px) auto;
    row-gap: 6px;
  }
  .street-key .main-street-key {
    grid-row: 2;
    grid-column: 1 / -1;
    margin-left: 0;
    padding-left: 4px;
    border: 0;
  }
}
.notice {
  pointer-events: auto;
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  bottom: 42px;
  max-width: calc(100% - 24px);
  width: max-content;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 10px;
  background: #172033;
  color: white;
  border: 1px solid #536078;
  border-radius: 12px;
  box-shadow: 0 6px 24px #0003;
  font: 13px/1.35 system-ui;
  overflow: auto;
}
button {
  padding: 6px;
  min-height: 36px;
  border: none;
  background: #ffffff12;
  color: #ffca9b;
  border-radius: 8px;
  cursor: pointer;
  white-space: nowrap;
}
.comparing .return {
  min-width: 70px;
  max-width: 48vw;
  text-overflow: ellipsis;
  overflow: hidden;
}
.comparing span {
  flex-shrink: 0;
  max-width: 34vw;
}
.comparing button:last-child {
  min-width: 36px;
  font-size: 19px;
}
.choices {
  bottom: auto;
  top: 76px;
  max-width: min(580px, calc(100% - 90px));
}
span {
  min-width: 64px;
}
@media (max-width: 767px) {
  .notice {
    bottom: 86px;
  }
  .choices {
    top: 64px;
    bottom: auto;
  }
  button {
    min-height: 44px;
  }
}
</style>
