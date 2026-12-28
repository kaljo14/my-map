<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Supercluster from 'supercluster'
import { Map as LibreMap, Marker, NavigationControl } from '@/mapRenderer'
import { key, type MarketPage, type Vertex } from '@/api/monitor'
import type { Bounds, MapPick } from '@/api/mapResults'
import { rentLabel, timeOnMarket, type AddressOffer } from '@/api/adresLocations'
import { houseLocation, settlementPoint } from '@/api/houseLocations'
import { tr, lang } from '@/language'
import MapLoader from '@/components/ui/MapLoader.vue'

type Camera = { center: Vertex; zoom: number }
const view = defineModel<Camera>('view')
const settlement = defineModel<string>('settlement', { required: true })
const props = defineProps<{
  areas?: MarketPage['areas']
  failed: boolean
  offers: AddressOffer[]
  selected?: AddressOffer
  highlight: string
}>()
const emit = defineEmits<{ select: [id: string]; hover: [id: string]; pick: [pick: MapPick]; retry: [] }>()
const canvas = ref<HTMLElement>()
const ready = ref(false)
const error = ref(false)
let map: LibreMap | undefined
let observer: ResizeObserver | undefined
let beforeDetail: Camera | undefined
let deadline: ReturnType<typeof setTimeout>
const markers: Marker[] = []
const region: [Vertex, Vertex] = [[22.74, 42.24], [24.38, 43.16]]
const selectedPlace = computed(() => settlementPoint(settlement.value))
const selectedLocation = computed(() => props.selected && houseLocation(props.selected))
const points = computed(() => props.offers.map(offer => ({ offer, location: houseLocation(offer) })))

// Facets cover every page of active inventory. Changes and failed facet reads
// use the loaded offers instead. Keep API settlement names for filtering.
const groups = computed(() => {
  const counts = new Map<string, number>()
  if (props.areas) {
    for (const area of props.areas) counts.set(area.neighborhood, area.count)
  } else {
    for (const { offer } of points.value) {
      const name = offer.neighborhood
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }
  return counts
})
const index = computed(() => new Supercluster<{ name: string; count: number }>({
  radius: 54, maxZoom: 15,
}).load([...groups.value].flatMap(([name, count]) => {
  const place = settlementPoint(name)
  if (!place) return []
  return [{
    type: 'Feature' as const,
    geometry: { type: 'Point' as const, coordinates: place.center },
    properties: { name, count },
  }]
})))

// A portal can give several ads exactly the same coordinates. Keep their IDs
// together even at street level so a click can reveal all of them in the list.
const pins = computed(() => new Supercluster<{ offer: AddressOffer; area: string }>({
  radius: 92, maxZoom: 22,
}).load(points.value.flatMap(({ offer, location }) => {
  if (!location) return []
  if (settlement.value === 'all' && settlementPoint(offer.neighborhood)) return []
  if (location.kind === 'area' && selectedPlace.value) return []
  return [{
    type: 'Feature' as const,
    geometry: { type: 'Point' as const, coordinates: location.center },
    properties: { offer, area: location.kind === 'area' ? location.name : '' },
  }]
})))

function marker(center: Vertex, text: string, title: string, style: string, click?: () => void, offsetY = 0) {
  const node = document.createElement(click ? 'button' : 'span')
  node.className = 'pin house-marker ' + style
  node.textContent = text
  node.title = title
  node.setAttribute('aria-label', title)
  if (click) node.onclick = click
  markers.push(new Marker({ element: node, offset: [0, offsetY] }).setLngLat(center).addTo(map!))
  return node
}
function highlightMarkers() {
  const name = props.offers.find(o => key(o) === props.highlight)?.neighborhood
  for (const m of markers) {
    const node = m.getElement()
    const matchesPlace = name && node.dataset.places?.split('|').includes(name)
    const matchesOffer = node.dataset.ids?.split(',').includes(props.highlight)
    node.classList.toggle('hot', !!props.highlight && !!(matchesOffer || matchesPlace))
    if (node.classList.contains('group')) node.dataset.label = matchesPlace ? name : ''
  }
}
function drawGroups(current: LibreMap, bounds: Bounds) {
  for (const feature of index.value.getClusters(bounds, Math.floor(current.getZoom()))) {
    const center = feature.geometry.coordinates as Vertex
    const p = feature.properties
    if ('cluster' in p) {
      const leaves = index.value.getLeaves(p.cluster_id, Infinity)
      const total = leaves.reduce((sum, f) => sum + f.properties.count, 0)
      const title = total + tr(' offers') + ' · ' + leaves.length + tr(' settlements · zoom in')
      const node = marker(center, String(total), title, 'group', () =>
        current.easeTo({ center, zoom: index.value.getClusterExpansionZoom(p.cluster_id) + 0.1 }))
      node.dataset.places = leaves.map(f => f.properties.name).join('|')
    } else {
      const title = p.name + ' · ' + p.count + tr(p.count === 1 ? ' offer' : ' offers')
      const node = marker(center, String(p.count), title, 'place', () => { settlement.value = p.name })
      node.dataset.places = p.name
      node.dataset.label = p.name
    }
  }
}
function drawPins(current: LibreMap, bounds: Bounds) {
  for (const feature of pins.value.getClusters(bounds, Math.floor(current.getZoom()))) {
    const center = feature.geometry.coordinates as Vertex
    const p = feature.properties
    if ('cluster' in p) {
      const leaves = pins.value.getLeaves(p.cluster_id, Infinity)
      const ids = leaves.map(leaf => key(leaf.properties.offer))
      const node = marker(center, String(ids.length), ids.length + tr(' offers · show in list'), 'price', () => {
        emit('pick', { center, ids: new Set(ids) })
        const zoom = Math.min(17, current.getZoom() + 2, pins.value.getClusterExpansionZoom(p.cluster_id))
        current.easeTo({ center, zoom: Math.max(current.getZoom(), zoom) })
      })
      node.dataset.ids = ids.join(',')
    } else {
      const id = key(p.offer)
      const label = p.area ? '≈ ' + p.area : rentLabel(p.offer, true)
      const title = label + ' · ' + timeOnMarket(p.offer).label
      const node = marker(center, label, title, p.area ? 'area' : 'price', () => emit('select', id))
      node.dataset.ids = id
      node.onmouseenter = () => emit('hover', id)
      node.onmouseleave = () => emit('hover', '')
    }
  }
}
function draw() {
  if (!map || !canvas.value?.clientWidth) return
  markers.splice(0).forEach(m => m.remove())
  const active = selectedLocation.value
  if (props.selected) {
    if (active) {
      const label = active.kind === 'area' ? '≈ ' + active.name : rentLabel(props.selected, true)
      marker(active.center, label, label + ' · ' + timeOnMarket(props.selected).label, active.kind === 'area' ? 'area' : 'price')
    }
    return
  }
  const b = map.getBounds()
  const bounds: Bounds = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]
  if (settlement.value === 'all') drawGroups(map, bounds)
  drawPins(map, bounds)
  if (selectedPlace.value) {
    const { center, name } = selectedPlace.value
    const ids = points.value.filter(p => p.location?.kind === 'area').map(p => key(p.offer))
    if (ids.length) {
      // Move only the area label, keeping portal markers at their coordinates.
      const point = map.project(center)
      const nearby = markers.map(m => map!.project(m.getLngLat())).filter(p => Math.abs(p.x - point.x) < 120)
      const offset = [0, 50, -50, 100, -100].find(y => nearby.every(p => Math.abs(p.y - point.y - y) > 40))
      marker(center, '≈ ' + name, name, 'area', undefined, offset).dataset.ids = ids.join(',')
    }
  }
  highlightMarkers()
}

function frame(duration = 400) {
  if (!map) return
  const location = selectedLocation.value
  const center = location?.center ?? selectedPlace.value?.center
  if (!props.selected && settlement.value !== 'all') {
    // Outlying pins can be several kilometres from the town centre.
    const positions = points.value.flatMap(p => p.location?.kind === 'pin' ? [p.location.center] : [])
    if (positions.length) {
      if (center) positions.push(center)
      const xs = positions.map(p => p[0])
      const ys = positions.map(p => p[1])
      map.fitBounds([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
        { maxZoom: 12, padding: 60, duration })
      return
    }
  }
  if (center) map.easeTo({ center, zoom: location?.kind === 'pin' ? 15 : 12, duration })
  else map.fitBounds(region, { padding: 32, duration })
}
function showRegion() {
  beforeDetail = undefined
  if (!props.selected && settlement.value === 'all') frame()
  emit('select', '')
  settlement.value = 'all'
}
watch([index, points, selectedLocation, settlement, lang], draw)
// The first page may arrive after the settlement changes. Pagination should
// leave a manually adjusted camera alone.
watch(() => !!props.offers.length, loaded => {
  if (loaded && settlement.value !== 'all' && !props.selected) frame()
})
watch([settlement, () => props.selected && key(props.selected)], ([area, id], [previousArea, previousId]) => {
  if (!map) return
  if (area !== previousArea) beforeDetail = undefined
  else if (id && !previousId) beforeDetail = { center: map.getCenter().toArray(), zoom: map.getZoom() }
  else if (!id && beforeDetail) {
    map.easeTo({ ...beforeDetail, duration: 400 })
    beforeDetail = undefined
    return
  }
  frame()
})
watch(() => props.highlight, highlightMarkers)
watch(view, camera => {
  if (!map || !camera) return
  const center = map.getCenter()
  if (Math.abs(center.lng - camera.center[0]) > 1e-6 || Math.abs(center.lat - camera.center[1]) > 1e-6 ||
      Math.abs(map.getZoom() - camera.zoom) > 0.0001) map.jumpTo(camera)
})

onMounted(() => {
  try {
    map = new LibreMap({
      container: canvas.value!,
      style: 'https://tiles.openfreemap.org/styles/positron',
      ...(view.value ?? { bounds: region, fitBoundsOptions: { padding: 32 } }),
      attributionControl: { compact: true },
    })
    map.addControl(new NavigationControl({ showCompass: false }))
    map.on('moveend', () => {
      if (!map || !canvas.value?.clientWidth) return
      view.value = { center: map.getCenter().toArray(), zoom: map.getZoom() }
      draw()
    })
    deadline = setTimeout(() => { error.value = true }, 15000)
    map.on('load', () => {
      clearTimeout(deadline)
      error.value = false
      ready.value = true
      draw()
    })
    observer = new ResizeObserver(() => map?.resize())
    observer.observe(canvas.value!)
    if (!view.value) frame(0)
    draw()
  } catch {
    error.value = true
  }
})
onBeforeUnmount(() => {
  clearTimeout(deadline)
  observer?.disconnect()
  map?.remove()
  map = undefined
})
</script>
<template>
  <div class="house-map">
    <div ref="canvas" class="canvas" :inert="!ready"></div>
    <MapLoader v-if="!ready && !error" variant="cover" :label="$t('loading.map')" />
    <div class="map-actions">
      <button v-if="ready" @click="showRegion">{{ tr('All settlements') }}</button>
      <span v-if="error" role="status">{{ tr('Basemap unavailable · use the list') }}</span>
      <span v-else-if="selected && !selectedLocation" role="status">{{ tr('Location unknown') }}</span>
      <span v-else-if="failed" role="status">{{ tr('Showing loaded houses only.') }}
        <button @click="emit('retry')">{{ tr('Retry') }}</button>
      </span>
    </div>
    <a class="source-credit" href="https://www.nsi.bg/nrnm/spatial-data-files" target="_blank" rel="noopener">
      {{ tr('Settlement locations · NSI') }}
    </a>
  </div>
</template>
<style scoped>
.house-map {
  position: relative;
  min-height: 278px;
  min-width: 0;
  overflow: hidden;
  border-radius: 12px;
  background: var(--color-bg-elevated);
}
.canvas { position: absolute; inset: 0; }
.map-actions {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 56px;
  display: flex;
  gap: 6px;
  align-items: start;
  flex-wrap: wrap;
  pointer-events: none;
}
.map-actions > * { pointer-events: auto; }
.map-actions span, .house-map .source-credit {
  color: var(--ink);
  padding: 5px 8px;
  font-size: 12px;
  background: var(--panel);
  border-radius: 6px;
}
.house-map .source-credit { position: absolute; left: 10px; bottom: 30px; font-size: 11px; }
.house-map :deep(.house-marker) {
  color: #351709;
  background: #ffac7c;
  border: 2px solid #fff;
  border-radius: 22px;
  box-shadow: 0 2px 6px #0005;
  padding: 0 6px;
  min-width: 32px;
  min-height: 32px;
  display: grid;
  place-items: center;
  font: 700 13px/1.2 system-ui;
  white-space: nowrap;
}
.house-map :deep(.group), .house-map :deep(.price) {
  min-height: 38px;
  min-width: 38px;
  color: white;
  background: #272320;
  border-color: #ffac7c;
}
.house-map :deep(.area) { border-style: dashed; padding: 8px 14px; }
.house-map :deep(.house-marker:is(:hover, :focus-visible, .hot)) {
  z-index: 3;
  box-shadow: 0 0 0 4px #cd542c99;
  background: #b9451d;
  color: white;
}
.house-map :deep(.place:is(:hover, :focus-visible, .hot)::after),
.house-map :deep(.group.hot::after) {
  content: attr(data-label);
  position: absolute;
  bottom: calc(100% + 6px);
  padding: 4px 8px;
  background: #272320;
  color: white;
  border-radius: 6px;
}
</style>
