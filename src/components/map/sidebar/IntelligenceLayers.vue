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
  isAccess,
  isGrid,
  kinds,
  say,
  sections,
  type IntelKey,
} from '@/composables/intelligence'
import { gridLegend } from '@/composables/intelligenceGrid'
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
        <p>{{ say(details[k].note, lang) }}</p>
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
        <a :href="details[k].url" target="_blank" rel="noopener"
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
p {
  margin: 4px 0;
}
a {
  display: block;
  color: #ffbe8e;
  padding: 3px 0;
}
@media (pointer: coarse) {
  select,
  button {
    font-size: 16px;
    min-height: 44px;
  }
}
</style>
