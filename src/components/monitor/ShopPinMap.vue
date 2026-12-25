<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { LngLat, LngLatBounds, Map as LibreMap, Marker, NavigationControl } from '@/mapRenderer'
import { observationDate, wording } from '@/composables/businessEvidence'
import { tr } from '@/language'
import { districtBounds } from '@/api/listingDistricts'
import type { Location } from '@/composables/buildingPicker'
import type { NearbyBusiness } from './shopSite'

const props = defineProps<{ point?: Location; district: string; nearby: NearbyBusiness[]; checked: boolean }>()
const emit = defineEmits<{ place: [point: Location] }>()
const canvas = ref<HTMLDivElement>()
const failed = ref(false)
const loaded = ref(false)
const selected = ref<NearbyBusiness>()
let map: LibreMap | undefined
let resize: ResizeObserver | undefined
let marker: Marker | undefined
let dots: Marker[] = []
let deadline: ReturnType<typeof setTimeout>

function drawRadius() {
  if (!map || !loaded.value) return
  if (map.getSource('shop-radius')) {
    map.removeLayer('shop-edge')
    map.removeLayer('shop-area')
    map.removeSource('shop-radius')
  }
  if (!props.checked || !props.point) return
  const { lat, lng } = props.point
  const bounds = LngLatBounds.fromLngLat(new LngLat(lng, lat), 500)
  // The outline is for orientation only. PostGIS computes the actual distances.
  const ring = Array.from({ length: 64 }, (_, i) => {
    const angle = i * Math.PI / 32
    return [lng + (bounds.getEast() - lng) * Math.cos(angle), lat + (bounds.getNorth() - lat) * Math.sin(angle)]
  })
  ring.push(ring[0]!)
  map.addSource('shop-radius', { type: 'geojson', data: { type: 'Polygon', coordinates: [ring] } })
  map.addLayer({ id: 'shop-area', source: 'shop-radius', type: 'fill',
    paint: { 'fill-color': '#176f65', 'fill-opacity': 0.1 } })
  map.addLayer({ id: 'shop-edge', source: 'shop-radius', type: 'line',
    paint: { 'line-color': '#176f65', 'line-width': 2, 'line-dasharray': [3, 2] } })
  map.fitBounds(bounds, { padding: 18, duration: 0 })
}

function render() {
  selected.value = undefined
  if (!map) return
  marker?.remove()
  for (const dot of dots) dot.remove()
  dots = []
  if (!props.point) return
  const point = props.point
  marker = new Marker({ color: '#cf5527', scale: 0.8 }).setLngLat(point).addTo(map)
  if (!map.getBounds().contains(point)) map.jumpTo({ center: point, zoom: 14.5 })
  for (const place of props.nearby) {
    const dot = document.createElement('button')
    dot.type = 'button'
    dot.title = place.name
    dot.setAttribute('aria-label', place.name)
    dot.addEventListener('click', event => {
      event.stopPropagation()
      selected.value = place
    })
    dot.className = 'nearby-dot'
    dots.push(new Marker({ element: dot }).setLngLat(place).addTo(map))
  }
}

function closeDetails(event: KeyboardEvent) {
  if (!selected.value) return
  event.stopPropagation()
  selected.value = undefined
}

function chooseCenter() {
  const centre = map?.getCenter()
  if (centre) emit('place', centre)
}
onMounted(() => {
  try {
    map = new LibreMap({
      container: canvas.value!, style: 'https://tiles.openfreemap.org/styles/positron',
      center: props.point ?? [23.322, 42.693], zoom: props.point ? 14.5 : 10,
      maxBounds: [[23.15, 42.55],[23.6,42.85]], cooperativeGestures: true,
      attributionControl: { compact: true },
    })
    const bounds = districtBounds(props.district)
    if (!props.point && bounds) map.fitBounds(bounds, { padding: 16, duration: 0, maxZoom: 15 })
    map.addControl(new NavigationControl({showCompass: false}))
    map.on('click', event => {
      if ((event.originalEvent.target as HTMLElement)?.closest('.nearby-dot')) return
      selected.value = undefined
      emit('place', event.lngLat)
    })
    deadline = setTimeout(() => { if (!loaded.value) failed.value = true }, 15000)
    map.on('load', () => { loaded.value = true; failed.value = false; clearTimeout(deadline) })
    resize = new ResizeObserver(() => map?.resize())
    resize.observe(canvas.value!)
    render()
  } catch {
    failed.value = true
  }
})
watch([() => props.point, () => props.nearby], render)
watch([loaded, () => props.checked, () => props.point], drawRadius)
onBeforeUnmount(() => {
  clearTimeout(deadline)
  resize?.disconnect()
  marker?.remove()
  for (const dot of dots) dot.remove()
  map?.remove()
})
</script>
<template>
  <div class="picker" @keydown.esc="closeDetails">
    <div ref="canvas" class="site-map" :aria-label="tr('Choose a shop location')" />
    <aside v-if="selected" role="status">
      <div>
        <strong>{{ selected.name }}</strong>
        <span>{{ Math.round(selected.metres) }} {{ tr('m') }} · {{ wording('straight line', 'по права линия') }}</span>
        <span>Lonctus · {{ wording('Last seen', 'Последно засечен') }} {{ observationDate(selected.seen) }}</span>
      </div>
      <button type="button" :aria-label="tr('Close')" @click="selected = undefined">×</button>
    </aside>
    <small v-if="failed" role="status">{{ tr('Map unavailable. You can still enter coordinates below.') }}</small>
    <button v-else type="button" class="center" :disabled="!loaded" @click="chooseCenter">{{ tr('Use map center') }}</button>
  </div>
</template>
<style scoped>
.picker { position: relative; }
.site-map { height: 230px; border-radius: 9px; background: #383433; overflow: hidden; }
.site-map :deep(.maplibregl-canvas) { cursor: crosshair; }
.site-map :deep(button.nearby-dot) { padding: 5px; min-height: 26px; width: 26px; height: 26px; background: transparent; border: 0; cursor: pointer; }
.site-map :deep(.nearby-dot::before) { display: block; content: ''; width: 16px; height: 16px; background: #176f65; border: 2px solid white; box-shadow: 0 1px 5px #0005; border-radius: 50%; }
aside { display: flex; justify-content: space-between; align-items: center; padding: 8px; border-radius: 6px; background: #e8f4f2; color: #172033; font-size: 13px; overflow-wrap: anywhere; }
aside span { display: block; }
aside button { min-height: 44px; min-width: 44px; cursor: pointer; color: #172033; font-size: 20px; background: transparent; border: 0; }
.monitor button.center { position: absolute; top: 8px; left: 8px; font-size: 12px; }
</style>
