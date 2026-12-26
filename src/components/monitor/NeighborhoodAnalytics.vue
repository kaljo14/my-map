<script setup lang="ts">
import { lang, tr, regionalLocale } from '@/language'
import AppSelect from '@/components/ui/AppSelect.vue'
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import type { ExpressionSpecification, Map as LibreMap } from 'maplibre-gl'
import type { MarketPage } from '@/api/monitor'
import type { Portal } from '@/api/adresLocations'
import NeighborhoodHistory from './NeighborhoodHistory.vue'
import { listingDistricts } from '@/api/listingDistricts'
import { isMarketTile } from '@/api/marketAreas'
import tiles from '@/api/tiles'
import auth from '@/services/auth'
import {
  compareLimit, mapColors, minMapSample, neighborhoodRows, neighborhoodScale,
  noDataColor, toggleNeighborhood, type Metric, type SortColumn,
} from './neighborhoodAnalytics'

const props = defineProps<{ market: MarketPage; sale: boolean; hasActivity: boolean; historyQuery?: URLSearchParams; source?: Portal }>()
const emit = defineEmits<{ district: [name: string] }>()
const id = useId()
const unit = computed(() => props.sale ? tr('€/m²') : tr('€/m²/month'))
const number = computed(() => new Intl.NumberFormat(regionalLocale.value, { maximumFractionDigits: 2 }))
const format = (value: number | null | undefined) => value == null ? '—' : number.value.format(value)
const districts = computed(() => (props.market.districts ?? []).map(row =>
  row.n >= minMapSample ? row : { ...row, median: null, total_median: null }))
const byName = computed(() => new Map(districts.value.map(row => [row.name, row])))
const boundaries = computed(() => listingDistricts([...byName.value.keys()]))
const mappedNames = computed(() => new Set(boundaries.value.values()))
const noBoundary = computed(() => byName.value.size - mappedNames.value.size)
const selected = ref<string[]>([])
const onlySelected = ref(false)
const query = ref('')
const searchInput = ref<HTMLInputElement>()
const selectedFilter = ref<HTMLInputElement>()
const sortColumn = ref<SortColumn>('count')
const ascending = ref(false)
const columns: { key: SortColumn; label: string }[] = [
  { key: 'name', label: 'Neighborhood' },
  { key: 'count', label: 'Active' },
  { key: 'median', label: 'Median €/m²' },
  { key: 'n', label: 'Priced sample' },
  { key: 'unpinned', label: 'Without saved pin' },
]
const extraColumns: { key: SortColumn; label: string }[] = [
  { key: 'total_median', label: 'Median €' },
  { key: 'span', label: 'Span (days)' },
  { key: 'new_count', label: 'First seen' },
  { key: 'withdrawn', label: 'Withdrawn' },
  { key: 'cuts', label: 'Cuts' },
]
const extended = computed(() => districts.value[0]?.cuts != null)
const rows = computed(() => neighborhoodRows(
  onlySelected.value ? districts.value.filter(row => selected.value.includes(row.name)) : districts.value,
  onlySelected.value ? '' : query.value, sortColumn.value, ascending.value,
))

function sort(key: SortColumn) {
  ascending.value = sortColumn.value === key ? !ascending.value : key === 'name'
  sortColumn.value = key
}

function select(name: string, fromChip = false) {
  const restoreFocus = selected.value.includes(name) && (fromChip || onlySelected.value)
  selected.value = toggleNeighborhood(selected.value, name)
  if (restoreFocus) {
    void nextTick(() => (selected.value.length ? selectedFilter.value : searchInput.value)?.focus())
  }
}

watch(byName, names => { selected.value = selected.value.filter(name => names.has(name)) })
watch(() => props.sale, () => { selected.value = [] })
watch(selected, names => { if (!names.length) onlySelected.value = false })

const mapOpen = ref(false)
const canvas = ref<HTMLElement>()
const mapStatus = ref<'loading' | 'ready' | 'failed'>('loading')
const metric = ref<Metric>('count')
const scale = computed(() => neighborhoodScale(boundaries.value, byName.value, metric.value))
const hovered = ref('')
const hoverRow = computed(() => byName.value.get(hovered.value))
const askingLink = computed(() => '/map?' + new URLSearchParams({
  layers: 'AskingPrices', market: 'off', pricing: props.sale ? 'sale' : 'rent', panel: 'layers',
  kind: props.historyQuery?.get('type') || '', terms: props.historyQuery?.get('vat') || '',
}))
const tileSource = 'sofiaplan_neighborhoods_tiles'
const fill = 'neighborhood-value'
const highlight = 'neighborhood-selected'
const label: ExpressionSpecification = ['get', 'label']
let map: LibreMap | undefined

function paint() {
  if (!map?.getLayer(fill)) return
  const entries = [...scale.value.colors]
  const groups = mapColors.flatMap(color => {
    const labels = entries.filter(([, value]) => value === color).map(([name]) => name)
    return labels.length ? [[labels, color] as const] : []
  })
  const [first, ...rest] = groups
  const color: string | ExpressionSpecification = first
    ? ['match', label, ...first, ...rest.flat(), noDataColor]
    : noDataColor
  map.setPaintProperty(fill, 'fill-color', color)
  const labels = [...boundaries.value].filter(([, name]) => selected.value.includes(name)).map(([key]) => key)
  map.setFilter(highlight, ['in', label, ['literal', labels]])
}

watch([scale, selected], paint)
const stopMap = watch(canvas, async (element, _, onCleanup) => {
  if (!element) return
  mapStatus.value = 'loading'
  hovered.value = ''
  let cancelled = false
  const deadline = window.setTimeout(() => { mapStatus.value = 'failed' }, 15000)
  onCleanup(() => {
    cancelled = true
    window.clearTimeout(deadline)
    map?.remove()
    map = undefined
  })
  try {
    const { Map, NavigationControl } = await import('@/mapRenderer')
    if (cancelled) return
    const instance = new Map({
      container: element,
      style: {
        version: 8,
        sources: {
          [tileSource]: { type: 'vector', tiles: [tiles.getSofiaPlanNeighborhoodsTileUrlTemplate()],
            minzoom: 8, maxzoom: 22, attribution: 'SofiaPlan' },
        },
        layers: [
          { id: 'background', type: 'background', paint: { 'background-color': '#edf0f4' } },
          { id: fill, type: 'fill', source: tileSource, 'source-layer': tileSource,
            paint: { 'fill-color': noDataColor } },
          { id: 'neighborhood-edge', type: 'line', source: tileSource, 'source-layer': tileSource,
            paint: { 'line-color': '#fff', 'line-width': 1 } },
          { id: highlight, type: 'line', source: tileSource, 'source-layer': tileSource,
            filter: ['in', label, ['literal', []]], paint: { 'line-color': '#903116', 'line-width': 3 } },
        ],
      },
      bounds: [[23.18, 42.60], [23.53, 42.79]],
      fitBoundsOptions: { padding: 18 },
      minZoom: 8,
      maxZoom: 17,
      renderWorldCopies: false,
      scrollZoom: false,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: { compact: true },
      async transformRequest(url, type) {
        if (type === 'Tile' && isMarketTile(url, window.location.origin)) {
          const token = await auth.getToken()
          if (token) return { url, headers: { Authorization: 'Bearer ' + token } }
        }
        return { url }
      },
    })
    map = instance
    instance.getCanvas().setAttribute('aria-label', tr('Sofia neighborhood map'))
    instance.getCanvas().setAttribute('aria-describedby', `${id}-map-help`)
    instance.addControl(new NavigationControl({ showCompass: false }))
    instance.on('load', paint)
    instance.on('sourcedata', event => {
      if (event.sourceId === tileSource && event.tile?.state === 'loaded') {
        window.clearTimeout(deadline)
        mapStatus.value = 'ready'
      }
    })
    instance.on('error', event => {
      if (mapStatus.value !== 'ready' && 'sourceId' in event && event.sourceId === tileSource) {
        mapStatus.value = 'failed'
      }
    })
    const lookup = (properties?: Record<string, unknown>) => {
      const key = properties?.label
      return typeof key === 'string' ? boundaries.value.get(key) ?? '' : ''
    }
    instance.on('mousemove', fill, event => {
      hovered.value = lookup(event.features?.[0]?.properties)
      instance.getCanvas().style.cursor = hovered.value ? 'pointer' : ''
    })
    instance.on('mouseleave', fill, () => {
      hovered.value = ''
      instance.getCanvas().style.cursor = ''
    })
    instance.on('click', fill, event => {
      const name = lookup(event.features?.[0]?.properties)
      if (name) emit('district', name)
    })
  } catch {
    window.clearTimeout(deadline)
    mapStatus.value = 'failed'
  }
}, { flush: 'post' })

onBeforeUnmount(stopMap)
</script>

<template>
  <section class="neighborhoods" :aria-labelledby="`${id}-title`">
    <h2 :id="`${id}-title`">{{ tr('Neighborhood intelligence') }}</h2>
    <p>
      {{ lang === 'bg'
        ? 'Броят включва всички активни обяви. Медианите изискват поне 10 сравними оферти с фиксирана цена от последните редовни проверки. Изберете един вид имот и една група по ДДС. Показаните цени са офертни.'
        : 'Counts include all active listings. Median asks require at least 10 comparable fixed prices from current scans. Choose one property type and VAT group. Final transaction prices can differ.' }}
    </p>
    <p v-if="!districts.length" role="status">{{ tr('No neighborhood data for these filters.') }}</p>
    <template v-else>
      <div class="tools">
        <a :href="askingLink">
          {{ lang === 'bg' ? 'Карта на офертните цени ↗' : 'Explore neighborhood asking prices ↗' }}
        </a>
        <button type="button" :aria-expanded="mapOpen" :aria-controls="`${id}-map`" @click="mapOpen = !mapOpen">
          {{ mapOpen ? tr('Hide neighborhood map') : tr('Show neighborhood map') }}
        </button>
      </div>
      <div v-show="mapOpen" :id="`${id}-map`" class="map-panel">
        <template v-if="mapOpen">
          <label>
            {{ tr('Map color') }}
            <AppSelect v-model="metric" :aria-label="tr('Map color')"
              :options="[{ value: 'median', label: tr('Median ask (') + unit + ')' }, { value: 'count', label: tr('Active listings') }]" />
          </label>
          <p :id="`${id}-map-help`">
            {{ tr('Choose a colored or matched area to view listings, or use its name in the table. Outlined areas are selected for comparison.') }}
          </p>
          <div ref="canvas" class="map-canvas"></div>
          <p v-if="mapStatus === 'loading'" role="status">{{ tr('Loading SofiaPlan boundaries…') }}</p>
          <p v-else-if="mapStatus === 'failed'" role="status">{{ tr('SofiaPlan boundaries unavailable. Use the table below.') }}</p>
          <p v-else class="map-readout">
            <template v-if="hoverRow">
              {{ hoverRow.name }} · {{ format(hoverRow.count) }} {{ tr('active ·') }}
              {{ hoverRow.median == null ? tr('Median unavailable') : `${format(hoverRow.median)} ${unit}` }}
              ({{ format(hoverRow.n) }} {{ tr('priced)') }}
            </template>
            <template v-else>{{ tr('Point to a matched area for its values.') }}</template>
          </p>
          <div class="legend">
            <span v-if="scale.min != null && scale.min !== scale.max" class="scale">
              {{ format(scale.min) }}
              <span class="swatches" aria-hidden="true">
                <i v-for="color in mapColors" :key="color" :style="{ backgroundColor: color }"></i>
              </span>
              {{ format(scale.max) }} {{ metric === 'median' ? unit : 'active' }}
            </span>
            <span v-else-if="scale.min != null">
              <i :style="{ backgroundColor: mapColors[1] }" aria-hidden="true"></i>
              {{ format(scale.min) }} {{ metric === 'median' ? unit : 'active' }}
            </span>
            <span v-else>{{ tr('No mapped values for this metric.') }}</span>
            <span>
              <i :style="{ backgroundColor: noDataColor }" aria-hidden="true"></i>
              {{ metric === 'median' ? `${tr('No usable median or fewer than')} ${minMapSample} ${tr('priced')}` : tr('No matched count') }}
            </span>
          </div>
        </template>
      </div>
      <p v-if="noBoundary">{{ noBoundary }} {{ noBoundary === 1 ? tr('area has') : tr('areas have') }} {{ tr('no matched boundary and appear only in the table.') }}</p>
      <p :id="`${id}-samples`">
        {{ tr('Small priced samples (under') }} {{ minMapSample }}{{ tr(') are marked in the table and not colored on the price map. A dash means unavailable, not zero. Listings without a saved pin can still count toward neighborhood totals.') }}
      </p>
      <div class="tools">
        <label v-if="!onlySelected">{{ tr('Search neighborhoods') }} <input ref="searchInput" v-model="query" type="search" /></label>
        <label>
          <input ref="selectedFilter" v-model="onlySelected" type="checkbox" :disabled="!selected.length" />
          {{ tr('Show selected only') }}
        </label>
        <span role="status">{{ selected.length }} {{ tr('of') }} {{ compareLimit }} {{ tr('selected') }}</span>
      </div>
      <ul v-if="selected.length" class="selection" :aria-label="tr('Selected neighborhoods')">
        <li v-for="name in selected" :key="name">
          <button type="button" :aria-label="`${tr('Remove ')}${name} ${tr('from comparison')}`" @click="select(name, true)">{{ name }} ×</button>
        </li>
      </ul>
      <NeighborhoodHistory v-if="selected.length >= 2 && historyQuery"
        :names="selected" :query="historyQuery" :source="props.source" :sale="sale" />
      <p v-if="!rows.length" role="status">{{ tr('No neighborhoods match your search.') }}</p>
      <div v-else class="table-wrap" tabindex="0" role="region" :aria-label="tr('Neighborhood comparison table')">
        <table :aria-describedby="`${id}-samples`">
          <thead>
            <tr>
              <th scope="col">{{ tr('Compare') }}</th>
              <th v-for="column in extended ? [...columns, ...extraColumns] : columns" :key="column.key" scope="col"
                :aria-sort="sortColumn === column.key ? (ascending ? 'ascending' : 'descending') : undefined">
                <button type="button" @click="sort(column.key)">
                  {{ column.key === 'median' ? tr('Median') + ' ' + unit : tr(column.label) }}
                  <span aria-hidden="true">{{ sortColumn === column.key ? (ascending ? '↑' : '↓') : '↕' }}</span>
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.name">
              <td>
                <label class="compare-cell">
                  <input type="checkbox" :checked="selected.includes(row.name)"
                    :disabled="selected.length >= compareLimit && !selected.includes(row.name)"
                    :aria-label="`Compare ${row.name}`" @change="select(row.name)" />
                </label>
              </td>
              <th scope="row">
                <button type="button" :aria-label="`View listings in ${row.name}`" @click="emit('district', row.name)">
                  {{ row.name }} ↗
                </button>
                <small v-if="!mappedNames.has(row.name)">{{ tr('No matched boundary') }}</small>
              </th>
              <td>{{ format(row.count) }}</td>
              <td>{{ format(row.median) }}</td>
              <td>
                {{ format(row.n) }}
                <small v-if="row.n > 0 && row.n < minMapSample">{{ tr('Small sample') }}</small>
              </td>
              <td>{{ format(row.unpinned) }}</td>
              <template v-if="extended">
                <td>{{ format(row.total_median) }}</td>
                <td>{{ format(row.span) }}</td>
                <td>{{ hasActivity ? format(row.new_count) : '—' }}</td>
                <td>{{ hasActivity ? format(row.withdrawn) : '—' }}</td>
                <td>{{ hasActivity ? format(row.cuts) : '—' }}</td>
              </template>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>

<style scoped>
.neighborhoods { margin-block: 1.5rem; min-width: 0; }
.tools, .legend, .selection { display: flex; flex-wrap: wrap; gap: .5rem 1rem; align-items: center; }
.tools, .map-panel, .selection { margin-block: .75rem; }
.tools label { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
.selection { list-style: none; padding: 0; }
.map-panel {
  padding: .75rem;
  border: 1px solid var(--line);
  border-radius: .75rem;
}
.map-canvas { height: clamp(16rem, 42vw, 25rem); width: 100%; border-radius: .5rem; overflow: hidden; }
.map-readout { min-height: 1.5em; }
.legend > span, .swatches { display: inline-flex; align-items: center; gap: .25rem; }
.legend i { width: .9rem; height: .9rem; border: 1px solid currentColor; }
.table-wrap {
  max-height: 28rem;
  overflow: auto;
  scroll-padding-top: 4rem;
  border: 1px solid var(--line);
  border-radius: .5rem;
}
table { width: 100%; border-collapse: separate; border-spacing: 0; font-variant-numeric: tabular-nums; }
thead {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--color-bg-elevated);
}
th, td { padding: .25rem .55rem; border-bottom: 1px solid var(--line); text-align: right; }
th:nth-child(2), tbody th { text-align: left; }
th:first-child, td:first-child { text-align: center; }
tbody td { white-space: nowrap; }
th button { font: inherit; text-align: inherit; }
tbody th button { text-decoration: underline; text-underline-offset: .15em; }
td :is(input, label) { cursor: pointer; }
.compare-cell { display: grid; place-items: center; min-height: 2.75rem; }
.compare-cell :disabled { cursor: not-allowed; }
small { display: block; font-weight: normal; }
button, .app-select, input[type='search'] { min-height: 2.75rem; max-width: 100%; }
input[type='search'] { min-width: 0; }
:is(button, input, .app-select, .table-wrap):focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -2px;
}
@media (max-width: 40rem) {
  th, td { padding-inline: .35rem; }
  .tools { align-items: flex-start; }
}
</style>
