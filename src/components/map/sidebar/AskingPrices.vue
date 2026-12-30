<script setup lang="ts">
import { businessSelector } from '@/businessSelector'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import * as maplibregl from 'maplibre-gl'
import { type ExpressionSpecification, type LayerSpecification, type LngLatLike, type MapLayerMouseEvent, type Map as LibreMap } from 'maplibre-gl'
import { lang, regionalLocale, tr } from '@/language'
import { useLayerStore } from '@/stores/layerStore'
import { districtBounds, listingDistricts } from '@/api/listingDistricts'
import { districtMatches } from '@/api/districts'
import { portalName, type Portal } from '@/api/adresLocations'
import tiles from '@/api/tiles'
import http from '@/api/httpClient'
import {
  askingPrices as state, offerHref, priceKinds, priceSnapshot, priceTerms,
  type PriceDistrict, type PriceSnapshot,
} from '@/composables/askingPrices'
import { closeCards, offerHit } from '@/composables/mapHits'
import { mapColors, neighborhoodScale, noDataColor } from '@/components/monitor/neighborhoodAnalytics'
import ToggleRow from '@/components/ui/ToggleRow.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import SidebarSection from '../SidebarSection.vue'

const store = useLayerStore()
const phrase = (en: string, bg: string) => lang.value === 'bg' ? bg : en
const title = computed(() => businessSelector ? tr('Price data for shops and offices') : phrase('Asking prices by neighborhood', 'Офертни цени по квартали'))
const unit = computed(() => state.sale ? '€/m²' : phrase('€/m²/month', '€/m²/месец'))
const term = (s: string) => s === 'unknown' ? phrase('VAT unknown', 'ДДС не е посочен') :
  s === 'included' ? phrase('VAT included', 'С включен ДДС') : phrase('VAT excluded', 'Без ДДС')
const statusText = {
  overdue: ['Overdue', 'Закъснение'],
  unscheduled: ['No scheduled scan', 'Без планирано обновяване'],
  unavailable: ['No complete scan', 'Няма пълна проверка'],
  current: ['Current', 'Актуално'],
} as const
const sourceStatus = (state: keyof typeof statusText) => statusText[state][lang.value === 'bg' ? 1 : 0]
const number = computed(() => new Intl.NumberFormat(regionalLocale.value, { maximumFractionDigits: 2 }))
const when = (date: string) => new Date(date).toLocaleString(regionalLocale.value, {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Sofia',
})
const snapshot = shallowRef<PriceSnapshot>()
const loading = ref(false)
const failed = ref(false)
const tileFailed = ref(false)
const retry = ref(0)
const search = ref('')
const districts = computed(() => snapshot.value?.districts ?? [])
const byName = computed(() => new Map(districts.value.map(row => [row.name, row])))
const boundaries = computed(() => listingDistricts([...byName.value.keys()]))
const mapped = computed(() => new Set(boundaries.value.values()))
const scale = computed(() => neighborhoodScale(boundaries.value, byName.value, state.metric))
const results = computed(() => districts.value.filter(row => !search.value.trim() || districtMatches(row.name, search.value.trim())))
const excluded = computed(() => snapshot.value?.portals.filter(p => p.state !== 'current') ?? [])
const none = computed(() => snapshot.value && !snapshot.value.portals.some(p => p.state === 'current'))
const outOfView = ref(false)
const tooFar = ref(false)
const notice = computed(() => {
  if (failed.value) return phrase('Prices unavailable.', 'Цените са недостъпни.')
  if (tileFailed.value) return phrase('Boundary tiles unavailable. Search by name.', 'Липсва карта с граници. Търсете по име.')
  if (none.value) return phrase('No current scans. Pricing paused.', 'Няма актуални проверки. Цените са скрити.')
  if (snapshot.value && !districts.value.length) return phrase('No comparable asks. Try another type or VAT group.', 'Няма сравними оферти. Сменете вида имот или ДДС.')
  if (tooFar.value) return phrase('Zoom in for neighborhoods.', 'Приближете за кварталите.')
  if (outOfView.value) return phrase('Outside Sofia city.', 'Извън град София.')
  return ''
})
const dismissed = ref(false)
watch([notice, () => state.visible, () => state.sale, () => state.kind, () => state.vat], () => { dismissed.value = false })
const selected = shallowRef<{ name: string; target: HTMLElement; sample?: PriceDistrict }>()
const sample = computed(() => selected.value?.sample)
const limit = ref(10)
const source = 'asking-price-districts'
const fill = 'asking-price-fill'
const edge = 'asking-price-edge'
let popup: maplibregl.Popup | undefined

function close() {
  popup?.remove()
  selected.value = undefined
  popup = undefined
}
async function inspect(map: LibreMap, name: string, lngLat: LngLatLike, matched = true) {
  if (!state.visible || map !== store.mapInstance || !snapshot.value) return
  close()
  const target = document.createElement('div')
  limit.value = 10
  selected.value = { name, target, sample: matched ? byName.value.get(name) : undefined }
  const mobile = window.matchMedia('(max-width:767px), (pointer:coarse)').matches
  if (mobile) state.focused++
  await nextTick()
  if (selected.value?.target !== target) return
  const container = map.getContainer()
  const dock = container.closest('.content-wrapper')?.querySelector('.dock.open')
  const left = !mobile && dock ? dock.clientWidth + 18 : 0
  map.easeTo({
    center: lngLat, zoom: Math.max(map.getZoom(), 11),
    offset: [left / 2, Math.min(mobile ? 145 : 115, container.clientHeight * 0.21)],
  })
  popup = new maplibregl.Popup({
    className: 'asking-price-popup', offset: 10, maxWidth: 'min(315px, 85vw)',
    padding: { left }, focusAfterOpen: false,
  }).setLngLat(lngLat).setDOMContent(target).addTo(map)
  popup.once('close', () => {
    if (selected.value?.target === target) { selected.value = undefined; popup = undefined }
  })
}

function choose(row: PriceDistrict) {
  const map = store.mapInstance
  if (!map) return
  closeCards(map)
  const bounds = districtBounds(row.name)
  // Unmatched names are selectable without assigning a fabricated location.
  if (!mapped.value.has(row.name) || !bounds || tileFailed.value) {
    if (!details.value) return
    limit.value = 10
    selected.value = { name: row.name, target: details.value, sample: row }
    void nextTick(() => details.value?.scrollIntoView({ block: 'nearest' }))
    return
  }
  const [[west, south], [east, north]] = bounds
  void inspect(map, row.name, [(west + east) / 2, (south + north) / 2])
}
const details = ref<HTMLDivElement>()

watch([() => state.visible, () => state.sale, () => state.kind, () => state.vat, retry], ([visible], _, cleanup) => {
  snapshot.value = undefined
  search.value = ''
  close()
  if (!visible) return
  const controller = new AbortController()
  let pending = false
  async function load() {
    if (pending || controller.signal.aborted) return
    pending = true
    loading.value = !snapshot.value
    failed.value = false
    try {
      const q = new URLSearchParams({ view: 'asking-map', vat: state.vat })
      if (state.kind) q.set('type', state.kind)
      const response = await http.get('/api/' + (state.sale ? 'sale' : 'rental') + '-offers?' + q,
        AbortSignal.any([controller.signal, AbortSignal.timeout(14000)]))
      if (!response.ok || response.headers.get('X-Market-View') !== 'asking-map') throw Error('Missing map')
      const next = priceSnapshot(await response.json())
      if (!controller.signal.aborted && snapshot.value?.version !== next.version) {
        close()
        snapshot.value = next
      }
    } catch {
      if (!controller.signal.aborted) {
        close()
        failed.value = true
        snapshot.value = undefined
      }
    } finally {
      pending = false
      if (!controller.signal.aborted) loading.value = false
    }
  }
  void load()
  const refresh = () => { if (!document.hidden) void load() }
  const timer = window.setInterval(refresh, 5 * 60 * 1000)
  document.addEventListener('visibilitychange', refresh)
  cleanup(() => {
    controller.abort()
    clearInterval(timer)
    document.removeEventListener('visibilitychange', refresh)
  })
}, { immediate: true })

watch([() => state.visible, () => store.mapInstance, retry], ([visible, map], _, cleanup) => {
  if (!map || !visible) return
  const active: LibreMap = map
  tileFailed.value = false
  function click(event: MapLayerMouseEvent) {
    const label = event.features?.[0]?.properties?.label
    if (!label || !snapshot.value) return
    const matched = boundaries.value.get(label)
    const name = matched ?? label
    const point = event.lngLat
    offerHit(active, event, 30, title.value + ' · ' + name, () => void inspect(active, name, point, !!matched))
  }
  function error(event: maplibregl.ErrorEvent) {
    if ('sourceId' in event && event.sourceId === source) tileFailed.value = true
  }
  function mount() {
    if (!map || map.getLayer(fill)) return
    map.addSource(source, { type: 'vector', tiles: [tiles.getSofiaPlanNeighborhoodsTileUrlTemplate()],
      minzoom: 8, maxzoom: 14, attribution: 'SofiaPlan · 2019' })
    const base = { source, 'source-layer': 'sofiaplan_neighborhoods_tiles', layout: { visibility: 'none' as const } }
    const before = map.getStyle().layers.find((layer: LayerSpecification) => !layer.id.startsWith('basemap-') || layer.type === 'symbol')?.id
    map.addLayer({ ...base, id: fill, type: 'fill', paint: { 'fill-opacity': 0.56 } }, before)
    map.addLayer({ ...base, id: edge, type: 'line', paint: { 'line-width': 1, 'line-color': '#f7fbff' } }, before)
    paint()
  }
  function paint() {
    if (!map?.getLayer(fill)) return
    const [first, ...others] = [...scale.value.colors]
    const expression: ExpressionSpecification | string = first
      ? ['match', ['get', 'label'], first[0], first[1], ...others.flat(), noDataColor] as ExpressionSpecification : noDataColor
    map.setPaintProperty(fill, 'fill-color', expression)
    for (const id of [fill,edge]) map.setLayoutProperty(id, 'visibility', districts.value.length ? 'visible' : 'none')
  }
  const view = () => {
    tooFar.value = active.getZoom() < 8
    // Outward-rounded bounds of pinAreas, the buffered SofiaPlan outlines.
    outOfView.value = !active.getBounds().intersects([[23.06,42.46], [23.63,42.87]])
  }
  view()
  map.on('moveend', view)
  const stop = watch([scale, snapshot], paint)
  map.on('error', error)
  map.on('click', fill, click)
  map.on('style.load', mount)
  if (map.getStyle()?.layers && (map.isStyleLoaded() || map.getSource('adres-locations'))) mount()
  else map.once('idle', mount)
  cleanup(() => {
    stop()
    close()
    map.off('moveend', view)
    map.off('error', error)
    map.off('click', fill, click)
    map.off('style.load', mount)
    map.off('idle', mount)
    if (!map.style) return
    for (const id of [edge, fill]) if (map.getLayer(id)) map.removeLayer(id)
    if (map.getSource(source)) map.removeSource(source)
  })
}, { immediate: true })
</script>

<template>
  <SidebarSection :title="phrase('Property market', 'Имотен пазар')" icon="real_estate_agent">
    <ToggleRow variant="sidebar" :label="title" :model-value="state.visible" @toggle="state.visible = !state.visible">
      <template #icon><span class="material-symbols-outlined">payments</span></template>
    </ToggleRow>

    <div v-if="state.visible" class="prices">
      <div class="switch">
        <button :aria-pressed="state.sale" @click="state.sale = true">{{ phrase('For sale', 'Продажби') }}</button>
        <button :aria-pressed="!state.sale" @click="state.sale = false">{{ phrase('For rent', 'Наеми') }}</button>
      </div>
      <AppSelect v-model="state.kind" :aria-label="phrase('Property type', 'Вид имот')"
        :options="(businessSelector ? ['Shop','Office'] : priceKinds).map(value => ({ value, label: value || 'All' }))" />
      <AppSelect v-model="state.vat" :aria-label="phrase('VAT terms', 'Условия за ДДС')"
        :options="priceTerms.map(value => ({ value, label: term(value) }))" />
      <div class="switch">
        <button :aria-pressed="state.metric === 'median'" @click="state.metric = 'median'">{{ phrase('Median', 'Медиана') }} {{ unit }}</button>
        <button :aria-pressed="state.metric === 'count'" @click="state.metric = 'count'">{{ phrase('Offers', 'Оферти') }}</button>
      </div>
      <p v-if="loading" role="status">{{ tr('Loading…') }}</p>
      <div v-if="notice" role="status">
        {{ notice }}
        <button v-if="failed || tileFailed || none" @click="retry++">{{ phrase('Retry', 'Нов опит') }}</button>
        <button v-else-if="tooFar || outOfView" @click="store.mapInstance?.easeTo({ center: [23.321,42.696], zoom: 11 })">{{ phrase('Go to Sofia', 'Към София') }}</button>
      </div>
      <template v-if="snapshot">
        <template v-if="districts.length">
          <div class="legend" v-if="scale.min != null && scale.max != null">
            <div class="swatches"><span v-for="color in mapColors" :key="color" :style="{ background: color }"></span></div>
            <div class="range"><span>{{ number.format(scale.min) }}</span><span>{{ number.format(scale.max) }}</span></div>
          </div>
          <p>{{ state.metric === 'median'
            ? phrase('Gray areas have fewer than 10 comparable offers or no matched sample.', 'Сивите зони са с под 10 сравними оферти или без съвпадаща извадка.')
            : phrase('Gray areas have no matched sample.', 'Сивите зони нямат съвпадаща извадка.') }}</p>
          <p v-if="!state.kind && state.metric === 'median'">{{ phrase('The median combines offers across property types.', 'Медианата обединява оферти от всички видове имоти.') }}</p>
          <p>{{ phrase('Citywide asks include offers without pins. Listing filters are separate.', 'Включени са и оферти без координати за целия град. Филтрите за обяви са отделни.') }}</p>
          <div ref="details"></div>
          <input v-model="search" type="search" :aria-label="phrase('Find a neighborhood', 'Търсене на квартал')"
            :placeholder="phrase('Find a neighborhood', 'Търсене на квартал')" />
          <small>{{ mapped.size }} {{ phrase('mapped', 'с граница') }} · {{ districts.length - mapped.size }} {{ phrase('without matched boundary', 'без съвпадаща граница') }}</small>
          <div class="areas">
            <p v-if="!results.length">{{ phrase('No matches', 'Няма съвпадения') }}</p>
            <button v-for="row in results" :key="row.name" @click="choose(row)">
              <span>{{ row.name }}<small v-if="!mapped.has(row.name)">{{ phrase('List only', 'Само в списъка') }}</small></span>
              <b>{{ row[state.metric] == null ? '—' : number.format(row[state.metric]!) }}</b>
            </button>
          </div>
        </template>
        <details>
          <summary>{{ phrase('Portal checks', 'Проверки на порталите') }} · {{ excluded.length }} {{ phrase('excluded', 'изключени') }}</summary>
          <p v-for="p in snapshot.portals" :key="p.source">
            {{ portalName(p.source) }} · {{ sourceStatus(p.state) }}<br>
            <small v-if="p.observed">{{ when(p.observed) }}</small>
          </p>
        </details>
      </template>
    </div>

    <Teleport v-if="state.visible && store.mapInstance && notice && !dismissed" :to="store.mapInstance.getContainer()">
      <div class="price-notice" role="status" @click.stop>
        <span>{{ title }} · {{ notice }}</span>
        <button :aria-label="phrase('Dismiss', 'Затвори')" @click="dismissed = true">×</button>
      </div>
    </Teleport>
    <Teleport v-if="selected" :to="selected.target">
      <article class="price-card">
        <header>
          <button v-if="selected.target === details" @click="close">{{ phrase('Close', 'Затвори') }}</button>
          <strong>{{ selected.name }}</strong>
          <span>{{ state.sale ? phrase('For sale', 'Продажби') : phrase('For rent', 'Наеми') }} · {{ tr(state.kind || 'All') }} · {{ term(state.vat) }}</span>
        </header>
        <template v-if="sample">
          <div class="metric" v-if="sample.median != null">
            <b>{{ number.format(sample.median) }} {{ unit }}</b>
            <span>{{ phrase('Median asking rate', 'Медианна офертна цена') }}</span>
            <span>{{ phrase('Middle 50%', 'Средни 50%') }} · {{ number.format(sample.low!) }}–{{ number.format(sample.high!) }} {{ unit }}</span>
          </div>
          <p v-else>{{ phrase('Too few comparable offers for a rate. Minimum 10.', 'Недостатъчно сравними оферти за цена. Минимум 10.') }}</p>
          <p>{{ number.format(sample.n) }} {{ phrase('eligible offers', 'сравними оферти') }} · {{ number.format(sample.unpinned) }} {{ phrase('without pins', 'без координати') }}</p>
          <p>{{ sample.portals.map(p => portalName(p)).join(' · ') }}</p>
          <small>{{ when(sample.oldest) }}<template v-if="when(sample.oldest) !== when(sample.latest)"> – {{ when(sample.latest) }}</template> · {{ phrase('Sofia time', 'софийско време') }}</small>
          <details>
            <summary>{{ phrase('Inspect included offers', 'Включени обяви') }} ({{ sample.n }})</summary>
            <div v-for="member in sample.members.slice(0, limit)" :key="member">
              <a :href="offerHref(sample.name, member)" target="_blank" rel="noopener">{{ portalName(member.split(':')[0] as Portal) }} · {{ member.split(':')[1] }} ↗</a>
            </div>
            <button v-if="sample.n > limit" @click="limit += 20">{{ phrase('More offers', 'Още обяви') }}</button>
          </details>
          <small>{{ phrase('Advertised prices can differ from signed deals.', 'Офертните цени може да се различават от сключените сделки.') }}</small>
        </template>
        <p v-else>{{ phrase('No matched sample for this neighborhood.', 'Няма съвпадаща извадка за този квартал.') }}</p>
        <small v-if="excluded.length">{{ phrase('Excluded', 'Изключени') }} · {{ excluded.map(p => portalName(p.source) + ' (' + sourceStatus(p.state) + ')').join(', ') }}</small>
        <footer>{{ phrase('Sofia city • Current listings', 'Град София • Текущи обяви') }}
          <a href="https://api.sofiaplan.bg/datasets/297" target="_blank" rel="noopener">{{ phrase('Boundaries', 'Граници') }} · SofiaPlan 2019 ↗</a>
        </footer>
      </article>
    </Teleport>
  </SidebarSection>
</template>

<style>
.maplibregl-popup.asking-price-popup { z-index: 12 !important; }
.asking-price-popup .maplibregl-popup-content { padding: 0; border-radius: 12px; background: white; }
.asking-price-popup .maplibregl-popup-close-button {
  color: #233446; font-size: 24px; width: 40px; height: 40px; padding: 0; z-index: 1;
}
</style>

<style scoped>
.prices { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; color: #d7d4cf; font: 13px/1.45 system-ui, sans-serif; }
.prices p, .price-card p { margin: 0; }
.prices input, .prices button { font: inherit; border: 1px solid #49413a; border-radius: 8px; padding: 8px; color: inherit; background: #1d1b19; }
.prices button, summary, .price-card button { cursor: pointer; }
.switch, .swatches, .range { display: flex; justify-content: space-between; }
.switch { gap: 4px; }
.switch button, .swatches span { flex: 1; }
.switch button[aria-pressed=true] { border-color: #db8463; color: #ffcbac; background:#442d26; }
.swatches { border-radius: 4px; overflow: hidden; height: 8px; }
.areas { max-height: 165px; overflow: auto; }
.areas button { display: flex; justify-content: space-between; gap: 6px; width: 100%; text-align: left; margin-bottom: 4px; }
.areas button:hover { border-color:#db8463; }
small { display: block; font-size: 12px; }
.price-card {
  display: grid; gap: 7px; color: #172033; background: white; border-radius: 12px;
  padding: 14px; max-height: min(390px, 52dvh); overflow: auto; font: 13px/1.4 system-ui, sans-serif;
  overflow-wrap: anywhere; color-scheme: light;
}
.price-card strong { display: block; font-size: 17px; padding-right: 22px; }
.price-card .metric { padding: 10px; background: #e7f4f1; color: #155750; border-radius: 8px; }
.price-card .metric b { display: block; font-size: 19px; }
.price-card .metric span, .price-card a { display: block; }
.price-card small, .price-card footer { color: #4a5b6d; font-size: 12px; }
.price-card a, .price-card summary { color: #125470; text-decoration: underline; padding-block: 4px; }
.price-card button { font: inherit; border: 1px solid #bdd0d6; border-radius: 6px; color: #172033; background: #fff; padding: 5px 8px; }
.price-card header button { float: right; }
.price-notice {
  position: absolute; z-index: 4; left: 50%; transform: translateX(-50%); bottom: 110px;
  width: max-content; max-width: min(390px, 90%); padding: 5px 8px 5px 14px; border-radius: 12px;
  color: #fff; background: #172033; box-shadow: 0 4px 16px #0004; display: flex; align-items: center;
  font: 13px/1.35 system-ui, sans-serif;
}
.price-notice button { border: none; background: transparent; padding: 0; color: #ffcbac; min-width: 44px; height: 44px; font-size: 20px; cursor: pointer; }
@media (pointer:coarse) {
  .prices button, .price-card button, summary { min-height: 44px; }
  .price-card a, summary { padding-block: 10px; }
}
</style>
