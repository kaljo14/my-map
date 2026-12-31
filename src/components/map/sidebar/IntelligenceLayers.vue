<script setup lang="ts">
import { useRoute } from 'vue-router'
import { lang, tr } from '@/language'
import { useLayerStore } from '@/stores/layerStore'
import { reviewDue } from '@/composables/layerCatalog'
import {
  businessGroups,
  collisionBreaks,
  collisionColors,
  collisions,
  destinationShapes,
  details,
  footfallPlaces,
  footfallThresholds,
  isAccess,
  isGrid,
  kinds,
  say,
  sections,
  streetMeasures,
  type IntelKey,
} from '@/composables/intelligence'
import { gridLegend } from '@/composables/intelligenceGrid'
import { trafficLegend, placeBands } from '@/composables/streetFootfall'
import StreetEvidence from './StreetEvidence.vue'
import MainStreetKey from '../MainStreetKey.vue'
import SidebarSection from '../SidebarSection.vue'
import ToggleRow from '../../ui/ToggleRow.vue'

const store = useLayerStore()
const r = store.intelligence
const o = r.options
const t = (en: string, bg: string) => (lang.value === 'bg' ? bg : en)
const linked = String(useRoute().query.layers ?? '').split(',')
function legend(k: IntelKey) {
  if (isGrid(k)) return gridLegend(k, lang.value)
  if (k === 'CollisionHistory')
    return collisionBreaks.map((b, i) => ({
      color: collisionColors[i]!,
      label: String(b),
    }))
  if (k === 'ParkGates')
    return [
      { color: '#177843', label: t('Within 25 m', 'До 25 м') },
      { color: '#646b78', label: t('Over 25 m', 'Над 25 м') },
    ]
  if (k === 'Crossings')
    return [{ color: '#8445a9', label: t('Crossing', 'Пресичане') }]
  if (k === 'Entrances')
    return [{ color: '#047869', label: t('Entrance', 'Вход') }]
  if (k === 'RetailCandidates')
    return [
      { color: '#bb4374', label: t('Unverified record', 'Непроверен запис') },
    ]
  if (k === 'HeritageAreas')
    return [
      {
        color: '#975079',
        label: t('Historical boundary', 'Историческа граница'),
      },
    ]
  if (k === 'Destinations')
    return [
      ...(o.geometry === 'points'
        ? []
        : [{ color: '#ee852d', label: t('Footprint', 'Площ') }]),
      ...(o.geometry === 'areas'
        ? []
        : [{ color: '#056ba0', label: t('Point', 'Точка') }]),
    ]
  return []
}
</script>
<template>
  <Teleport v-if="r.streetCard" :to="r.streetCard.target">
    <StreetEvidence
      :point="r.streetCard.point"
      :first="r.referenceStreet"
      @compare="r.compare"
    />
  </Teleport>
  <SidebarSection
    v-for="group in sections"
    :key="group.icon"
    :title="say(group.title, lang)"
    :icon="group.icon"
    :default-open="
      group.keys.some((k) => linked.includes(k)) ||
      (group === sections[0] && !linked.some(Boolean))
    "
  >
    <template v-for="k in group.keys" :key="k">
      <ToggleRow
        variant="sidebar"
        :label="say(details[k].title, lang)"
        :model-value="r.enabled.has(k)"
        @toggle="r.toggle(k)"
      >
        <template #icon
          ><span class="material-symbols-outlined" aria-hidden="true">{{
            details[k].icon
          }}</span></template
        >
      </ToggleRow>
      <section v-if="r.enabled.has(k)" :data-intelligence="k">
        <template v-if="k === 'StreetFootfall'">
          <div
            class="street-colors"
            role="group"
            :aria-label="t('Colour streets by', 'Оцветяване на улиците')"
          >
            <button
              v-for="(label, measure) in streetMeasures"
              :key="measure"
              type="button"
              :aria-pressed="o.streetBy === measure"
              @click="o.streetBy = measure"
            >
              {{ say(label, lang) }}
            </button>
          </div>
          <label>
            {{
              o.streetBy === 'city'
                ? t('Minimum Sofia rating', 'Минимална оценка за София')
                : t('Minimum local rank', 'Минимален местен ранг')
            }}
            <select v-model="o.footfall">
              <option
                v-for="{ value, label } in footfallThresholds"
                :key="value"
                :value="value"
              >
                {{ say(label, lang) }}
              </option>
            </select>
          </label>
          <label>
            {{ t('Minimum places within 200 m', 'Минимум обекти до 200 м') }}
            <select v-model="o.minPlaces">
              <option
                v-for="value in footfallPlaces"
                :key="value"
                :value="value"
              >
                {{ value ? value + '+' : t('Any number', 'Без ограничение') }}
              </option>
            </select>
          </label>
        </template>
        <template v-if="k === 'Destinations'">
          <label
            >{{ t('Destination type', 'Вид обект') }}
            <select v-model="o.destination">
              <option value="all">{{ t('All types', 'Всички видове') }}</option>
              <option v-for="(pair, id) in kinds" :key="id" :value="id">
                {{ say(pair, lang) }}
              </option>
            </select></label
          >
          <label
            >{{ t('Show', 'Покажи') }}
            <select v-model="o.geometry">
              <option
                v-for="(pair, id) in destinationShapes"
                :key="id"
                :value="id"
              >
                {{ say(pair, lang) }}
              </option>
            </select></label
          >
        </template>
        <label v-if="k === 'RetailCandidates'"
          >{{ t('Business category', 'Категория') }}
          <select v-model="o.business">
            <option v-for="(pair, id) in businessGroups" :key="id" :value="id">
              {{ say(pair, lang) }}
            </option>
          </select>
        </label>
        <label v-if="k === 'CollisionHistory'"
          >{{ t('Report type', 'Тип произшествие') }}
          <select v-model="o.collision">
            <option v-for="(pair, id) in collisions" :key="id" :value="id">
              {{ say(pair, lang) }}
            </option>
          </select>
        </label>
        <label v-if="isAccess(k)"
          >{{ t('Access measure', 'Показател за достъп') }}
          <select v-model="o.average">
            <option :value="false">
              {{ t('Nearest facility', 'Най-близък обект') }}
            </option>
            <option :value="true">
              {{ t('Mean of nearest', 'Средно за най-близките') }}
              {{ k === 'EVAccess' ? 5 : 3 }}
            </option>
          </select>
        </label>
        <div v-if="r.errors.has(k)" role="alert">
          {{ t('Layer unavailable', 'Няма данни за слоя') }}
          <button @click="r.retry(k)">{{ tr('Retry') }}</button>
        </div>
        <div v-else-if="r.pending.has(k)" role="status">
          {{ t('Loading…', 'Зареждане…') }}
        </div>
        <button
          v-else-if="store.reference.outside"
          @click="
            store.mapInstance?.easeTo({
              center: [23.321, 42.696],
              zoom: Math.max(details[k].zoom, 13),
            })
          "
        >
          {{ t('Return to Sofia', 'Към София') }}
        </button>
        <button
          v-else-if="store.reference.zoom < details[k].zoom"
          @click="store.mapInstance?.easeTo({ zoom: details[k].zoom + 1 })"
        >
          {{ t('Zoom in for this layer', 'Увеличете картата за слоя') }}
        </button>
        <div v-else-if="r.missing.has(k)" role="status">
          {{
            t('No matching features in view.', 'Няма съвпадения в този изглед.')
          }}
        </div>
        <template v-if="k === 'StreetFootfall'">
          <ul v-if="o.streetBy === 'places'" class="place-key">
            <li
              v-for="band in placeBands"
              :key="band.min"
              :class="{ muted: band.min < o.minPlaces }"
            >
              <i :style="{ background: band.color }"></i>{{ band.range }}
            </li>
          </ul>
          <ul class="traffic-key">
            <li
              v-for="band in o.streetBy === 'places'
                ? []
                : trafficLegend(o.streetBy)"
              :key="band.min"
              :class="{ muted: band.max < o.footfall }"
            >
              <i :style="{ background: band.color }"></i>
              {{ say(band.title, lang) }}
              <span>{{ band.range }}</span>
            </li>
            <li v-if="!o.footfall && !o.minPlaces">
              <i class="insufficient"></i>
              {{ t('Insufficient data', 'Недостатъчно данни') }}
            </li>
            <li v-if="o.streetBy !== 'places'" class="main-street">
              <MainStreetKey />
            </li>
          </ul>
          <p>
            <strong>{{
              t(
                'Tap a street to see nearby places or compare two sections.',
                'Докоснете улица, за да видите близките обекти или да сравните два участъка.',
              )
            }}</strong>
          </p>
        </template>
        <div
          v-if="legend(k).length"
          class="key"
          :class="{ classes: k === 'LandUse' || !isGrid(k) }"
        >
          <small
            v-if="(isGrid(k) && k !== 'LandUse') || k === 'CollisionHistory'"
            >{{ t('Lower bounds', 'Долни граници')
            }}{{ k === 'SurfaceHeat' ? ' · °C' : '' }}</small
          >
          <span v-for="step in legend(k)" :key="step.color"
            ><i :style="{ background: step.color }"></i>{{ step.label }}</span
          >
        </div>
        <p v-if="k === 'StreetFootfall' && o.streetBy === 'places'">
          {{
            t(
              'Colours show mapped destinations within 200 m of each section’s midpoint. Transit and separate mall tenants are excluded. Check which entrances face the street.',
              'Цветът показва броя обекти до 200 м от средата на участъка, без спирки и отделни обекти в молове. Проверете кои входове гледат към улицата.',
            )
          }}
        </p>
        <p v-else>{{ say(details[k].note, lang) }}</p>
        <p v-if="isGrid(k)">
          {{
            t(
              '100 m grid. Tap a cell for its value.',
              'Мрежа 100 м. Докоснете клетка за стойност.',
            )
          }}
          {{
            k === 'Residents100m'
              ? t(
                  'Zeros and missing cells are transparent.',
                  'Нулите и липсващите данни са прозрачни.',
                )
              : t('Blank cells have no value.', 'Празните клетки са без данни.')
          }}
        </p>
        <p
          v-if="
            [
              'Destinations',
              'Crossings',
              'Entrances',
              'RetailCandidates',
            ].includes(k)
          "
        >
          {{ t('Partial coverage.', 'Частично покритие.') }}
        </p>
        <p v-if="reviewDue(details[k].review)" role="status">
          {{ t('Source review overdue', 'Необходима е нова проверка') }}
        </p>
        <template v-if="k === 'StreetFootfall'">
          <details class="reliability">
            <summary>
              {{ t('How reliable is this?', 'Колко надеждна е оценката?') }}
            </summary>
            <p>
              {{
                t(
                  'In 348 comparisons from 27 counters in Lozenets in June 2024, the Sofia rating agreed with the busier location 64% of the time. Counting places within 200 m alone reached 66%.',
                  'При 348 сравнения по данни от 27 брояча в Лозенец през юни 2024 г. оценката за София посочи по-оживеното място в 64% от случаите. Само броят обекти до 200 м даде 66%.',
                )
              }}
            </p>
            <p>
              {{
                t(
                  'Agreement was 57% for gaps of 1–19 points and 86% for larger gaps. Counters repeat, and matching them to streets is uncertain. Results apply only to this sample.',
                  'Съвпаденията са 57% при разлика 1–19 точки и 86% при по-голяма разлика. Броячите се повтарят и е трудно да се свържат с точната улица. Резултатите важат само за тази извадка.',
                )
              }}
            </p>
            <p>
              {{
                t(
                  'The comparison tool flagged a higher Sofia rating and more places in just 16 pairs. Counters agreed in 11 of those.',
                  'Само при 16 двойки инструментът открои участък с по-висока оценка за София и повече обекти. При 11 от тях броячите потвърдиха избора.',
                )
              }}
            </p>
            <a
              href="/intelligence/footfall/validation.json"
              target="_blank"
              rel="noopener"
              >{{ t('View results (JSON)', 'Резултати (JSON)') }} ↗</a
            >
          </details>
          <small>{{ details[k].source }}</small>
          <a :href="details[k].url" target="_blank" rel="noopener">
            {{
              t('Sources, method and licences', 'Източници, метод и лицензи')
            }}
            ↗
          </a>
        </template>
        <a v-else :href="details[k].url" target="_blank" rel="noopener"
          >{{ details[k].source }} ↗</a
        >
        <a
          v-if="['Destinations', 'Crossings', 'Entrances'].includes(k)"
          :href="'/intelligence/' + details[k].file + '.json'"
          download
        >
          {{ t('Download GeoJSON', 'Изтеглете GeoJSON') }} · ODbL 1.0
        </a>
        <a
          v-if="k === 'ParkGates'"
          href="https://api.sofiaplan.bg/datasets/235"
          target="_blank"
          rel="noopener"
          >{{ t('Park boundaries', 'Граници на парковете') }} ↗</a
        >
        <a
          v-if="isAccess(k)"
          href="/intelligence/grids.json"
          target="_blank"
          rel="noopener"
          >{{ t('Sources and methods', 'Източници и методи') }} ↗</a
        >
        <a
          v-if="k === 'HeritageAreas'"
          href="https://sofiaplan.bg/portfolio/oup-sofia/"
          target="_blank"
          rel="noopener"
          >{{
            t('Check master plan changes', 'Проверете измененията на ОУП')
          }}
          ↗</a
        >
        <small v-if="isAccess(k) || k === 'Residents100m'">{{
          t(
            '© European Union 2026. Cropped and adapted. Eurostat is not responsible for this analysis.',
            '© Европейски съюз 2026. Изрязани и преработени данни. Евростат не носи отговорност за този анализ.',
          )
        }}</small>
        <small v-if="k === 'TreeCover'"
          >© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel
          data (2021) processed by ESA WorldCover consortium</small
        >
        <small v-if="k === 'LandUse'"
          >Generated using European Union’s Copernicus Land Monitoring Service
          information.
          <a
            href="https://doi.org/10.2909/05ae1ee1-e550-4e66-b74d-4926322d981a"
            target="_blank"
            rel="noopener"
            >DOI ↗</a
          ></small
        >
      </section>
    </template>
  </SidebarSection>
</template>
<style scoped>
:global(.maplibregl-marker.street-reference) {
  pointer-events: none;
  background: #122541;
  color: white;
  border: 2px solid white;
  border-radius: 50%;
  box-shadow: 0 1px 5px #0006;
  font: bold 13px/23px system-ui;
  text-align: center;
  width: 27px;
  height: 27px;
}
:global(.context-card.street-card) {
  gap: 4px;
  line-height: 1.35;
  max-height: min(460px, 54vh, var(--available-height, 460px));
}
:global(.context-card.street-card small:not(:first-child)) {
  padding: 0;
}
.reliability summary {
  cursor: pointer;
  font-weight: 600;
  color: #ffbe8e;
  padding: 6px 0;
}
:global(.commercial-search) {
  border-radius: 8px;
  border: 0;
  background: #25262c;
  color: white;
  padding: 10px 12px;
  min-height: 42px;
  margin-top: 4px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
:global(.commercial-search:hover) {
  background: #43312b;
}

section {
  font-size: 12px;
  line-height: 1.5;
  color: #d4d7de;
  margin: 0 6px 8px;
  padding: 4px 8px 10px 12px;
  border-left: 2px solid #ffffff27;
  overflow-wrap: anywhere;
}
label,
small {
  display: block;
}
small {
  font-size: 11px;
  color: #c3c4cf;
}
select,
button {
  display: block;
  width: 100%;
  margin: 4px 0 8px;
  padding: 8px;
  color: #f6f7fb;
  background: #242730;
  border: 1px solid #636976;
  border-radius: 7px;
  cursor: pointer;
  font-size: 13px;
}
button {
  color: #ffbd93;
}
.key {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  margin: 6px 0;
  font-variant-numeric: tabular-nums;
}
.key small {
  width: 100%;
}
.key span {
  display: inline-flex;
  align-items: center;
  font-size: 11px;
  gap: 4px;
}
.key i {
  display: inline-block;
  width: 11px;
  height: 11px;
  flex-shrink: 0;
  border-radius: 3px;
}
.key.classes i {
  width: 14px;
}
.street-colors,
.place-key {
  display: flex;
  gap: 4px;
}
.street-colors button {
  color: #eee;
  background: #161920;
  border-color: #ffffff26;
  font-size: 12px;
  padding: 6px 2px;
}
.street-colors [aria-pressed='true'] {
  color: #ffbe8e;
  background: #382a29;
  border-color: #c7885e;
}
.place-key {
  padding: 0;
  list-style: none;
  margin: 10px 0;
  font-size: 11px;
}
.place-key li {
  flex: 1;
  text-align: center;
}
.place-key i {
  display: block;
  height: 5px;
  border-radius: 3px;
  margin-bottom: 3px;
}
.place-key .muted {
  opacity: 0.4;
}
.traffic-key {
  margin: 8px 0;
  padding: 0;
  font-variant-numeric: tabular-nums;
}
.traffic-key li {
  display: grid;
  grid-template-columns: 24px 1fr auto;
  align-items: center;
  gap: 8px;
  line-height: 1.65;
}
.traffic-key i {
  height: 5px;
  border-radius: 3px;
}
.traffic-key .main-street {
  display: flex;
  border-top: 1px solid #ffffff24;
  margin-top: 4px;
  padding-top: 4px;
}
.traffic-key .insufficient {
  height: 0;
  border-top: 3px dashed #818996;
}
.traffic-key .muted {
  color: #979daa;
}
.traffic-key .muted i {
  opacity: 0.3;
}
p {
  margin: 4px 0;
}
a {
  display: block;
  color: #ffbe8e;
  padding: 3px 0;
}
@media (max-width: 767px), (pointer: coarse) {
  :global(.context-card.street-card) {
    max-height: clamp(140px, min(62vh, 100dvh - 260px), 540px);
  }
}
@media (pointer: coarse) {
  select,
  button {
    font-size: 16px;
    min-height: 44px;
  }
}
</style>
