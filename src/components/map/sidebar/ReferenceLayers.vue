<script setup lang="ts">
import { lang, tr } from '@/language'
import { businessSelector } from '@/businessSelector'
import { useLayerStore } from '@/stores/layerStore'
import { isPopulationLayer, reviewDue, worldPopLicense, worldPopSource } from '@/composables/layerCatalog'
import { censusLegend, censusMetrics } from '@/composables/censusAge'
import PoiStatus from '../PoiStatus.vue'
import SidebarSection from '../SidebarSection.vue'
import ToggleRow from '../../ui/ToggleRow.vue'
const store = useLayerStore()
const r = store.reference
const text = (en: string, bg: string) => (lang.value === 'bg' ? bg : en)
</script>
<template>
  <SidebarSection
    :title="text('City and access', 'Град и достъп')"
    icon="location_city"
    :default-open="false"
  >
    <template v-for="e in r.entries" :key="e.key">
      <ToggleRow
        variant="sidebar"
        :label="e[lang]"
        :model-value="r.enabled[e.key]"
        @toggle="r.toggle(e.key)"
      >
        <template #icon
          ><span class="material-symbols-outlined">{{ e.icon }}</span></template
        >
      </ToggleRow>
      <section v-if="r.enabled[e.key]">
        <small>
          <i v-if="e.key === 'CyclingPlanned'" class="planned" :style="{ color: e.color }"></i>
          <i v-else :style="{ background: e.color }"></i>{{ e.source }}
        </small>
        <p v-if="reviewDue(e.review)" role="status">
          {{ text('Source review overdue', 'Необходима е нова проверка') }}
        </p>
        <div v-if="r.errors.has(e.key)" role="alert">
          {{ text('Data unavailable', 'Липсват данни') }}
          <button @click="r.retry(e.key)">{{ tr('Retry') }}</button>
        </div>
        <div v-else-if="r.pending.has(e.key)" role="status">
          {{ text('Loading…', 'Зареждане…') }}
        </div>
        <button
          v-else-if="r.outside"
          @click="
            store.mapInstance?.easeTo({ center: [23.321, 42.696], zoom: 13 })
          "
        >
          {{ text('Return to Sofia', 'Към София') }}
        </button>
        <button
          v-else-if="
            (e.key === 'HealthFacilities' && r.zoom < 12) || r.zoom < 8
          "
          @click="store.mapInstance?.easeTo({ zoom: 13 })"
        >
          {{
            text('Zoom in to see details', 'Увеличете картата за подробности')
          }}
        </button>
        <div v-else-if="r.missing.has(e.key)" role="status">
          {{
            text(
              'No matching features in this view.',
              'Няма съвпадения в този изглед.',
            )
          }}
        </div>
        <template v-if="isPopulationLayer(e.key)">
          <label v-if="businessSelector && e.key === 'Census2021'">
            {{ text('Shade cells by', 'Оцветяване по') }}
            <select v-model="r.age">
              <option
                v-for="metric in censusMetrics"
                :key="metric.id"
                :value="metric.id"
              >
                {{ metric[lang] }}
              </option>
            </select>
          </label>
          <label
            >{{ text('Minimum total residents per cell', 'Минимум жители общо в клетка') }}
            <select v-model.number="r.threshold">
              <option
                v-for="(n, j) in [0, 1000, 5000, 10000, 15000]"
                :key="n"
                :value="n"
              >
                {{ j ? n + '+' : text('All', 'Всички') }}
              </option>
            </select>
          </label>
          <div class="ramp">
            <span
              v-for="band in censusLegend(businessSelector && e.key === 'Census2021' ? r.age : '')"
              :key="band.label"
            >
              <i :style="{ background: band.color }"></i>{{ band.label }}
            </span>
          </div>
          <template v-if="e.key === 'Population2026'">
            <p class="population-note">{{ text('Modeled population for 2026 per 1 km².', 'Моделна оценка за 2026 г. на 1 км².') }}</p>
            <div class="population-credit">
              <a :href="worldPopSource" target="_blank" rel="noopener">WorldPop Global2 ↗</a>
              <a :href="worldPopLicense" target="_blank" rel="noopener">CC BY 4.0 ↗</a>
            </div>
          </template>
          <template v-else>
            <p class="population-note">
              {{
                businessSelector && r.age.endsWith('Pct')
                  ? text(
                      'Share of all residents in each 1 km² cell in 2021. Cells without a valid share are hidden.',
                      'Дял от всички жители в клетка от 1 км² през 2021 г. Клетките без валиден дял са скрити.',
                    )
                  : text('Counts from the 2021 census per 1 km².', 'Преброяване през 2021 г. на 1 км².')
              }}
            </p>
            <a
              href="https://ec.europa.eu/eurostat/web/gisco/geodata/population-distribution/population-grids"
              target="_blank"
              rel="noopener"
              >{{ text('Eurostat · © EU 2026', 'Евростат · © ЕС 2026') }}
              · {{ text('cropped and reprojected', 'изрязани и препроектирани данни') }} ↗</a
            >
          </template>
        </template>
        <select
          v-if="e.key === 'HealthFacilities'"
          v-model="r.facility"
          :aria-label="e[lang]"
        >
          <option value="">{{ text('All types', 'Всички видове') }}</option>
          <option v-for="t in r.types" :key="t.value" :value="t.value">
            {{ t.label }}
          </option>
        </select>
        <p v-if="['HealthFacilities', 'Cycleways'].includes(e.key)">
          {{
            text(
              'Partial coverage · © OpenStreetMap contributors',
              'Частично покритие · © OpenStreetMap',
            )
          }}
        </p>
        <p v-if="e.key === 'CyclingPlanned'">
          {{
            text(
              'Dashed lines show 2020 proposals. Some routes may have changed or opened since then.',
              'Прекъснатите линии показват предложения от 2020 г. Някои трасета може вече да са променени или изградени.',
            )
          }}
        </p>
        <template v-if="e.key === 'RailwayStations'">
          <p>{{ text('Annual passengers · 2019 or 2016', 'Пътници годишно · 2019 или 2016 г.') }}</p>
          <div class="rail-legend" :style="{ '--rail-color': e.color }">
            <span>
              {{ text('Fewer', 'По-малко') }}
              <i v-for="size in [13, 17, 23]" :key="size" :style="{ width: size + 'px' }"></i>
              {{ text('More', 'Повече') }}
            </span>
            <span><i class="unknown"></i>{{ text('No data', 'Без данни') }}</span>
          </div>
          <p>{{ text('Select a station for arrivals and departures. Locations from SofiaPlan.', 'Изберете гара за броя пристигнали и заминали пътници. Местоположение по Софияплан.') }}</p>
        </template>
      </section>
    </template>
    <ToggleRow
      :label="tr('OSM POIs')"
      variant="sidebar"
      :model-value="store.osmPois.showOsmPois"
      @toggle="store.toggleOsmPois()"
    >
      <template #icon
        ><span class="material-symbols-outlined">pin_drop</span></template
      >
    </ToggleRow>
    <PoiStatus v-if="store.osmPois.showOsmPois" />
    <details>
      <summary>
        {{ text('Planning and official maps', 'Планове и официални карти') }}
      </summary>
      <a
        target="_blank"
        rel="noopener"
        href="https://sofiaplan.bg/portfolio/oup-sofia/"
        >{{ text('Master plan and amendments', 'ОУП и изменения') }} ↗</a
      >
      <a
        target="_blank"
        rel="noopener"
        href="https://www.bd-dunav.bg/content/upravlenie-na-vodite/plan-za-upravlenie-na-riska-ot-navodneniia-2022-2027/karti-na-zaplahata-i-riska-ot-navodneniiaF/karti-porechie-r-iskarF/"
        >{{
          text('Iskar flood maps · 2022–2027', 'Наводнения · Искър · 2022–2027')
        }}
        ↗</a
      >
      <a target="_blank" rel="noopener" href="https://www.sofia.bg/en/w/7791869"
        >{{ text('City cycling projects', 'Общински велопроекти') }} ↗</a
      >
    </details>
  </SidebarSection>
</template>
<style scoped>
section,
details {
  color: #ced3df;
  font-size: 12px;
  line-height: 1.55;
  padding: 6px 12px 10px;
}
small {
  display: block;
  font-size: 12px;
}
summary {
  cursor: pointer;
}
select,
button {
  background: #242730;
  color: white;
  border: 1px solid #676d78;
  border-radius: 6px;
  padding: 7px;
  margin: 5px 0;
  width: 100%;
}
i {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 3px;
  margin-right: 5px;
}
i.planned {
  width: 26px;
  height: 0;
  border-top: 3px dashed;
  border-radius: 0;
  vertical-align: middle;
}
.rail-legend,
.rail-legend span {
  display: flex;
  align-items: center;
  gap: 5px;
}
.rail-legend {
  flex-wrap: wrap;
  gap: 8px 18px;
}
.rail-legend i {
  box-sizing: border-box;
  height: auto;
  aspect-ratio: 1;
  margin: 0;
  border: 2px solid white;
  border-radius: 50%;
  background: var(--rail-color);
}
.rail-legend .unknown {
  width: 14px;
  border: 2px solid var(--rail-color);
  background: white;
}
a {
  display: block;
  color: #ffbe8e;
  padding-top: 5px;
}
.ramp {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 3px;
  text-align: center;
  font-size: 11px;
}
.ramp i {
  display: block;
  width: 100%;
  margin: 3px 0;
}
.population-note {
  margin: 6px 0 0;
}
.population-credit {
  display: flex;
  flex-wrap: wrap;
  gap: 0 10px;
}
:global(.maplibregl-popup-content) {
  color: #172033;
}
:global(.context-card) {
  font: 13px/1.45 system-ui;
  color: #172033;
  display: grid;
  gap: 6px;
  padding: 8px;
  max-height: 42vh;
  overflow: auto;
  overflow-wrap: anywhere;
}
:global(.context-card strong) {
  font-size: 17px;
}
:global(.context-card b) {
  color: #943d0b;
  font-size: 15px;
}
:global(.context-card small) {
  padding-right: 29px;
  font-size: 12px;
}
:global(.context-popup .maplibregl-popup-close-button) {
  width: 42px;
  height: 42px;
  font-size: 22px;
}
:global(.context-popup .maplibregl-popup-content) {
  color: #172033;
  background: white;
  border-radius: 12px;
}
:global(.context-card a) {
  color: #215ea9;
  font-weight: 600;
}
</style>
