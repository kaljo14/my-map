<script setup lang="ts">
import { tr } from '@/language'
import AppSelect from '@/components/ui/AppSelect.vue'
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { Map as LibreMap, Marker, NavigationControl } from '@/mapRenderer'
import auth from '@/services/auth'
import tiles from '@/api/tiles'
import { listingDistricts, districtBounds } from '@/api/listingDistricts'
import { isMarketTile } from '@/api/marketAreas'
import { fitCount } from './neighborhoodLabels'
import Supercluster from 'supercluster'
import { mapOffer, rentLabel, category, type AddressOffer } from '@/api/adresLocations'
import { key, type MarketPage, type Vertex } from '@/api/monitor'
import MapLoader from '@/components/ui/MapLoader.vue'
import type { Bounds, MapPick } from '@/api/mapResults'

const neighborhood = defineModel<string>('neighborhood', { default: '' })
const view = defineModel<{ center: Vertex; zoom: number }>('view')
const props = defineProps<{
  offers: AddressOffer[]
  areas?: MarketPage['areas']
  districts: string[]
  sale: boolean
  highlight: string
  flags: Map<string, string>
  focus?: AddressOffer
  polygon?: Vertex[]
  editable?: boolean
  fullScreen?: boolean
}>()
const emit = defineEmits<{
  pick: [pick: MapPick]
  viewport: [bounds: Bounds]
  hover: [id: string]
  area: [vertices: Vertex[]]
  expand: []
}>()
const el = ref<HTMLElement>()
let map: LibreMap | undefined
let observer: ResizeObserver
const error = ref(false)
const ready = ref(false)
let loadDeadline: ReturnType<typeof setTimeout>
const markers: Marker[] = []
const areaUnavailable = ref(false)
const boundaries = computed(() => listingDistricts(props.districts, neighborhood.value))
const source = 'sofiaplan_neighborhoods_tiles'
const layer = 'market-areas'
function updateAreas() {
  if (!map || !map.getLayer(layer)) return
  const names = [...boundaries.value.keys()]
  map.setFilter(layer, ['in', ['get', 'label'], ['literal', names]])
  map.setFilter(layer + '-line', ['in', ['get', 'label'], ['literal', names]])
}
function highlightArea() {
  if (!map?.getLayer(layer)) return
  const labels = [...boundaries.value].filter(([, name]) => name === neighborhood.value).map(([label]) => label)
  map.setPaintProperty(layer, 'fill-opacity', labels.length ? ['case', ['in', ['get', 'label'], ['literal', labels]], 0.46, 0.08] : 0.19)
  map.setPaintProperty(layer + '-line', 'line-width', labels.length ? ['case', ['in', ['get', 'label'], ['literal', labels]], 3.5, 1] : 1.5)
}
const selectedBounds = computed(() => districtBounds(neighborhood.value))
function frameArea() {
  const bounds = selectedBounds.value
  if (bounds) map?.fitBounds(bounds, { padding: 32, maxZoom: 14, duration: 450 })
}
watch(neighborhood, () => {
  highlightArea()
  if (neighborhood.value) frameArea()
})
function addAreas() {
  if (!map || map.getSource(source)) return
  map.addSource(source, {
    type: 'vector',
    tiles: [tiles.getSofiaPlanNeighborhoodsTileUrlTemplate()],
    minzoom: 8,
    maxzoom: 22,
  })
  const base = { source, 'source-layer': source }
  map.addLayer({
    ...base,
    id: layer,
    type: 'fill',
    paint: { 'fill-color': '#d97757', 'fill-opacity': 0.19 },
  })
  map.addLayer({
    ...base,
    id: layer + '-line',
    type: 'line',
    paint: { 'line-color': '#c86843', 'line-width': 1.5 },
  })
  map.on('click', layer, (e) => {
    if (draft.value || (e.originalEvent.target as Element)?.closest('.pin')) return
    const name = e.features?.[0]?.properties?.label
    const district = boundaries.value.get(name)
    if (district) neighborhood.value = district
  })
  updateAreas()
  highlightArea()
}
watch(boundaries, () => {
  updateAreas()
  highlightArea()
})
const draft = ref<Vertex[] | null>(null)
const outline = ref('')
function project() {
  outline.value = (draft.value ?? props.polygon ?? [])
    .map((v) => {
      const point = map!.project(v)
      return point.x + ',' + point.y
    })
    .join(' ')
}
watch([draft, () => props.polygon], project, { deep: true })
function apply() {
  if (!draft.value || draft.value.length < 3) return
  emit('area', draft.value)
  draft.value = null
}

const index = computed(() =>
  new Supercluster<{ offer: AddressOffer }>({ radius: 92, maxZoom: 22 }).load(
    props.offers.flatMap((offer) => {
      const pin = mapOffer(offer)
      return pin
        ? [
            {
              type: 'Feature' as const,
              geometry: { type: 'Point' as const, coordinates: [pin.lng, pin.lat] },
              properties: { offer },
            },
          ]
        : []
    }),
  ),
)
function highlightMarkers() {
  for (const marker of markers) {
    const node = marker.getElement()
    node.classList.toggle(
      'hot',
      !!props.highlight && !!node.dataset.ids?.split(',').includes(props.highlight),
    )
  }
}
type Label = NonNullable<ReturnType<typeof fitCount>> & { name: string }
const labels = ref<Label[]>([])

function clearCounts() { labels.value = [] }
function drawCounts() {
  const current = map
  if (!props.areas || !current?.getLayer(layer) || current.isMoving()) return clearCounts()
  const counts = new Map(props.areas.map(a => [a.neighborhood, a.count]))
  const best = new Map<string, Label>()
  const { clientWidth, clientHeight } = current.getCanvas()
  // Tiles can split a neighborhood, and some names cover several polygons.
  // Keep only the roomiest visible placement for each inventory total.
  for (const feature of current.queryRenderedFeatures({ layers: [layer] })) {
    const name = boundaries.value.get(feature.properties.label)
    if (!name || !counts.has(name)) continue
    const geometry = feature.geometry
    const polygons = geometry.type === 'MultiPolygon' ? geometry.coordinates
      : geometry.type === 'Polygon' ? [geometry.coordinates] : []
    for (const polygon of polygons) {
      const label = fitCount(polygon.map(ring => ring.map(point => {
        const { x, y } = current.project([point[0]!, point[1]!])
        return [x, y]
      })), counts.get(name)!)
      if (!label || label.radius <= (best.get(name)?.radius ?? 0)) continue
      const halfWidth = label.size * String(label.count).length * 0.32 + 2
      const halfHeight = label.size * 0.575 + 2
      if (Math.min(label.x, clientWidth - label.x) < halfWidth ||
          Math.min(label.y, clientHeight - label.y) < halfHeight) continue
      best.set(name, { ...label, name })
    }
  }
  labels.value = [...best.values()]
}
function draw() {
  if (!map || !el.value?.clientWidth) return
  markers.splice(0).forEach((m) => m.remove())
  const b = map.getBounds()
  const bounds: Bounds = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]
  emit('viewport', bounds)
  drawCounts()
  if (props.areas) return
  for (const point of index.value.getClusters(bounds, Math.floor(map.getZoom()))) {
    const center = point.geometry.coordinates as [number, number]
    const p = point.properties
    const node = document.createElement('button')
    node.className = 'pin'
    if ('cluster' in p) {
      node.classList.add('group')
      node.textContent = String(p.point_count)
      const leaves = index.value.getLeaves(p.cluster_id, Infinity)
      const ids = leaves.map(i => key(i.properties.offer))
      node.dataset.ids = ids.join(',')
      node.setAttribute('aria-label', p.point_count + tr(' offers · show in list'))
      node.onclick = () => {
        if (!map || draft.value) return
        const first = leaves[0]!.geometry.coordinates
        const samePin = leaves.every(({ geometry: { coordinates: c } }) =>
          c[0] === first[0] && c[1] === first[1])
        const target = samePin ? first as Vertex : center
        if (props.fullScreen) map.jumpTo({ center: target })
        emit('pick', { center: target, ids: new Set(ids) })
        // Repeated coordinates never split, even at maximum zoom.
        const zoom = samePin ? Math.max(map.getZoom(), 16) :
          Math.min(map.getZoom() + 2, index.value.getClusterExpansionZoom(p.cluster_id))
        map.easeTo({ center: target, zoom })
      }
    } else {
      const o = p.offer
      const flag = props.flags.get(key(o)) ?? ''
      node.dataset.ids = key(o)
      node.dataset.flag = flag
      node.textContent =
        ({ cut: '↓ ', increase: '↑ ', withdrawn: '× ', new: '+ ', relisted: '↻ ' }[flag] ?? '') +
        rentLabel(o, props.sale)
      node.title = tr(category(o)) + ' · ' + (o.neighborhood || tr('Sofia'))
      node.setAttribute('aria-label', node.title + ' · ' + node.textContent)
      node.onclick = () => {
        if (draft.value) return
        if (props.fullScreen) map?.jumpTo({ center })
        emit('pick', { center, ids: new Set([key(o)]) })
      }
      node.onmouseenter = () => emit('hover', key(o))
      node.onmouseleave = () => emit('hover', '')
    }
    markers.push(new Marker({ element: node }).setLngLat(center).addTo(map))
  }
  highlightMarkers()
}
function focusOffer() {
  const p = props.focus && mapOffer(props.focus)
  if (p) map?.jumpTo({ center: [p.lng, p.lat], zoom: 16 })
}
watch([index, () => props.flags, () => props.areas], draw)
watch(() => props.highlight, highlightMarkers)
watch(() => props.focus, focusOffer)
watch(view, camera => {
  if (!map || !camera) return
  const center = map.getCenter()
  if (Math.abs(center.lng - camera.center[0]) > 1e-6 || Math.abs(center.lat - camera.center[1]) > 1e-6 ||
      Math.abs(map.getZoom() - camera.zoom) > 0.0001) map.jumpTo(camera)
})
onMounted(() => {
  try {
    map = new LibreMap({
      container: el.value!,
      style: 'https://tiles.openfreemap.org/styles/positron',
      center: view.value?.center ?? [23.322, 42.693],
      zoom: view.value?.zoom ?? 10.7,
      async transformRequest(url, type) {
        if (type === 'Tile' && isMarketTile(url, window.location.origin)) {
          const token = await auth.getToken()
          if (token) return { url, headers: { Authorization: 'Bearer ' + token } }
        }
        return { url }
      },
      attributionControl: { compact: true },
    })
    map.addControl(new NavigationControl({ showCompass: false }))
    map.on('moveend', () => {
      if (!map || !el.value?.clientWidth) return
      view.value = { center: map.getCenter().toArray(), zoom: map.getZoom() }
      draw()
    })
    map.on('movestart', clearCounts)
    map.on('idle', drawCounts)
    map.on('move', project)
    map.on('click', (e) => draft.value?.push([e.lngLat.lng, e.lngLat.lat]))
    project()
    map.on('error', (event) => {
      if ('sourceId' in event && event.sourceId === source) areaUnavailable.value = true
      if (!map?.getStyle()?.layers?.length) error.value = true
    })
    map.on('sourcedata', (event) => {
      if (event.sourceId === source && event.isSourceLoaded && event.tile?.state === 'loaded') {
        areaUnavailable.value = false
      }
    })
    loadDeadline = setTimeout(() => { error.value = true }, 15000)
    map.on('load', () => {
      clearTimeout(loadDeadline)
      ready.value = true
      error.value = false
      addAreas()
      draw()
    })
    observer = new ResizeObserver(() => {
      if (!el.value?.clientWidth) return
      map?.resize()
      draw()
    })
    observer.observe(el.value!)
    if (!view.value && neighborhood.value && !props.focus) frameArea()
    focusOffer()
    draw()
  } catch {
    error.value = true
  }
})
onBeforeUnmount(() => {
  clearTimeout(loadDeadline)
  observer?.disconnect()
  map?.remove()
})

const districtOptions = computed(() => [
  { value: '', label: 'All neighborhoods and towns' },
  ...props.districts.map(value => ({ value, label: tr(value) })),
])
</script>
<template>
  <div class="geo" :class="{ drawing: draft }">
    <div ref="el" class="canvas" :inert="!ready"></div>
    <button v-for="label in labels" :key="label.name" class="area-count" type="button"
      :disabled="!!draft" :title="label.name" @click="neighborhood = label.name"
      :aria-label="label.name + ', ' + label.count + tr(' offers')"
      :style="{ left: label.x + 'px', top: label.y + 'px', fontSize: label.size + 'px',
        clipPath: 'circle(' + label.radius + 'px)' }">{{ label.count }}</button>
    <MapLoader v-if="!ready && !error" variant="cover" :label="$t('loading.map')" />
    <svg v-if="outline" aria-hidden="true">
      <polygon :points="outline" stroke="var(--accent)" stroke-width="3" fill="#d9775722" />
    </svg>
    <button
      v-if="!editable && (ready || error)"
      class="expand-map"
      type="button"
      :title="tr('Open full map')"
      :aria-label="tr('Open full map')"
      @click="emit('expand')"
    >
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7" />
      </svg>
    </button>
    <div v-if="editable && ready" class="drawtools">
      <template v-if="draft">
        <button @click="apply" :disabled="draft.length < 3">
          {{ draft.length < 3 ? tr('Tap 3+ points · ') + draft.length : tr('Apply area') }}
        </button>
        <button @click="draft.pop()">{{ tr('Undo') }}</button><button @click="draft = null">{{ tr('Cancel') }}</button>
      </template>
      <button v-else-if="polygon?.length" @click="emit('area', [])">{{ tr('Clear area') }}</button>
      <button v-else @click="draft = []">{{ tr('Draw area') }}</button>
    </div>
    <div v-if="ready && districts.length && !draft" class="area-picker">
      <AppSelect v-model="neighborhood" :aria-label="tr('Listings by neighborhood or town')"
        :options="districtOptions" />
      <small v-if="neighborhood && !selectedBounds">{{ tr('Filtered by name · no unique outline') }}</small>
      <small v-if="areaUnavailable" role="status">{{ tr('Boundaries unavailable · use the menu') }}</small>
    </div>
    <span v-if="error" class="map-error" role="status">{{ tr('Basemap unavailable · use the list') }}</span>
  </div>
</template>
<style scoped>
.geo button.area-count {
  position: absolute;
  transform: translate(-50%, -50%);
  background: transparent;
  cursor: pointer;
  border: none;
  padding: 2px;
  color: #682b17;
  font: 800 1rem/1.15 Arial, sans-serif;
  -webkit-text-stroke: 3px white;
  paint-order: stroke fill;
}
.geo button.area-count:disabled { pointer-events: none; }
.geo button.area-count:hover { color: #b8431e; }
.geo {
  position: relative;
  min-height: 278px;
  background: var(--color-bg-elevated);
  overflow: hidden;
  border-radius: 12px;
}
.map-error {
  position: absolute;
  inset: auto 10px 10px;
  width: fit-content;
  padding: 6px 10px;
  border-radius: 6px;
  color: var(--color-text);
  background: var(--color-bg);
}
.geo .expand-map {
  position: absolute;
  top: 10px;
  left: 10px;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  color: var(--color-text);
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  box-shadow: 0 2px 6px #08090c40;
  cursor: pointer;
}
.geo .expand-map:is(:hover, :focus-visible) {
  color: var(--color-accent);
  outline: 2px solid var(--color-accent);
}
@media (pointer: coarse) {
  .geo .expand-map { width: 44px; height: 44px; }
}
.area-picker {
  position: absolute;
  bottom: 30px;
  left: 10px;
  width: min(295px, calc(100% - 62px));
  display: flex;
  flex-direction: column;
  max-height: calc(100% - 90px);
  background: var(--panel);
  border: 2px solid var(--accent);
  border-radius: 9px;
  overflow: hidden;
  color: var(--ink);
  font: 600 13px system-ui;
  box-shadow: 0 2px 6px #08090c40;
}
.area-picker .app-select { width: 100%; flex-shrink: 0; }
.drawtools {
  position: absolute;
  top: 10px;
  left: 10px;
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  right: 50px;
  pointer-events: none;
}
.drawtools button {
  pointer-events: auto;
}
.geo > svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.drawing :deep(.pin) {
  pointer-events: none;
}
.drawing :deep(canvas) {
  cursor: crosshair;
}
.canvas {
  position: absolute;
  inset: 0;
}
.geo span {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 4px;
  background: var(--panel);
}
.geo :deep(.pin) {
  background: var(--color-surface);
  color: var(--color-text-inv);
  padding: 5px 8px;
  border: 1px solid var(--color-muted);
  border-radius: 18px;
  box-shadow: 0 2px 6px #08090c40;
  font: 700 12px system-ui;
}
.geo :deep(.group) {
  background: var(--color-bg);
  color: var(--ink);
  min-width: 36px;
  height: 36px;
  border: 2px solid var(--ink);
}
.geo :deep([data-flag='cut']) {
  color: #335e84;
}
.geo :deep([data-flag='withdrawn']) {
  color: #9e3026;
}
.geo :deep(.pin.hot),
.geo :deep(.pin:hover) {
  background: var(--accent);
  color: var(--color-bg);
  z-index: 3;
}
</style>
