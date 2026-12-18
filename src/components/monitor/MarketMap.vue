<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { Map as LibreMap, Marker, NavigationControl } from 'maplibre-gl'
import Supercluster from 'supercluster'
import { mapOffer, rentLabel, category, type AddressOffer } from '@/api/adresLocations'
import { key, type Vertex } from '@/api/monitor'

const props = defineProps<{
  offers: AddressOffer[]
  sale: boolean
  highlight: string
  flags: Map<string, string>
  focus?: AddressOffer
  polygon?: Vertex[]
  editable?: boolean
}>()
const emit = defineEmits<{ select: [offer: AddressOffer]; hover: [id: string]; area: [vertices: Vertex[]] }>()
const el = ref<HTMLElement>()
let map: LibreMap | undefined
let observer: ResizeObserver
const error = ref(false)
const markers: Marker[] = []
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
  new Supercluster<{ offer: AddressOffer }>({ radius: 62, maxZoom: 15 }).load(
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
function highlight() {
  for (const marker of markers) {
    const node = marker.getElement()
    node.classList.toggle(
      'hot',
      !!props.highlight && !!node.dataset.ids?.split(',').includes(props.highlight),
    )
  }
}
function draw() {
  if (!map) return
  markers.splice(0).forEach((m) => m.remove())
  const b = map.getBounds()
  for (const point of index.value.getClusters(
    [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
    Math.floor(map.getZoom()),
  )) {
    const center = point.geometry.coordinates as [number, number]
    const p = point.properties
    const node = document.createElement('button')
    node.className = 'pin'
    if ('cluster' in p) {
      node.classList.add('group')
      node.textContent = String(p.point_count)
      node.dataset.ids = index.value
        .getLeaves(p.cluster_id, Infinity)
        .map((i) => key(i.properties.offer))
        .join(',')
      node.onclick = () => map?.easeTo({ center, zoom: index.value.getClusterExpansionZoom(p.cluster_id) })
    } else {
      const o = p.offer
      const flag = props.flags.get(key(o)) ?? ''
      node.dataset.ids = key(o)
      node.dataset.flag = flag
      node.textContent =
        ({ cut: '↓ ', increase: '↑ ', withdrawn: '× ', new: '+ ', relisted: '↻ ' }[flag] ?? '') +
        rentLabel(o, props.sale)
      node.title = category(o) + ' · ' + (o.neighborhood || o.offer_id)
      node.onclick = () => emit('select', o)
      node.onmouseenter = () => emit('hover', key(o))
      node.onmouseleave = () => emit('hover', '')
    }
    markers.push(new Marker({ element: node }).setLngLat(center).addTo(map))
  }
  highlight()
}
function focus() {
  const p = props.focus && mapOffer(props.focus)
  if (p) map?.jumpTo({ center: [p.lng, p.lat], zoom: 16 })
}
watch([index, () => props.flags], draw)
watch(() => props.highlight, highlight)
watch(() => props.focus, focus)
onMounted(() => {
  try {
    map = new LibreMap({
      container: el.value!,
      style: 'https://tiles.openfreemap.org/styles/positron',
      center: [23.322, 42.693],
      zoom: 10.7,
      attributionControl: { compact: true },
    })
    map.addControl(new NavigationControl({ showCompass: false }))
    map.on('moveend', draw)
    map.on('move', project)
    map.on('click', (e) => draft.value?.push([e.lngLat.lng, e.lngLat.lat]))
    project()
    map.on('error', () => {
      if (!map?.getStyle()?.layers?.length) error.value = true
    })
    map.on('load', () => {
      error.value = false
      draw()
    })
    observer = new ResizeObserver(() => map?.resize())
    observer.observe(el.value!)
    focus()
    draw()
  } catch {
    error.value = true
  }
})
onBeforeUnmount(() => {
  observer?.disconnect()
  map?.remove()
})
</script>
<template>
  <div class="geo" :class="{ drawing: draft }">
    <div ref="el" class="canvas"></div>
    <svg v-if="outline" aria-hidden="true">
      <polygon :points="outline" stroke="#00776f" stroke-width="3" fill="#00776f22" />
    </svg>
    <div v-if="editable" class="drawtools">
      <template v-if="draft">
        <button @click="apply" :disabled="draft.length < 3">
          {{ draft.length < 3 ? 'Tap 3+ points · ' + draft.length : 'Apply area' }}
        </button>
        <button @click="draft.pop()">Undo</button><button @click="draft = null">Cancel</button>
      </template>
      <button v-else-if="polygon?.length" @click="emit('area', [])">Clear area</button>
      <button v-else @click="draft = []">Draw area</button>
    </div>
    <span v-if="error">Basemap unavailable · use the list</span>
  </div>
</template>
<style scoped>
.geo {
  position: relative;
  min-height: 278px;
  background: #e6eeef;
  overflow: hidden;
  border-radius: 12px;
}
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
  background: white;
}
.geo :deep(.pin) {
  background: #fff;
  color: #152f45;
  padding: 5px 8px;
  border: 1px solid #81919f;
  border-radius: 18px;
  box-shadow: 0 2px 6px #14314830;
  font: 700 12px system-ui;
}
.geo :deep(.group) {
  background: #163957;
  color: white;
  min-width: 36px;
  height: 36px;
  border: 2px solid white;
}
.geo :deep([data-flag='cut']) {
  color: #005fa9;
}
.geo :deep([data-flag='withdrawn']) {
  color: #ae3243;
}
.geo :deep(.pin.hot),
.geo :deep(.pin:hover) {
  background: #007a71;
  color: white;
  z-index: 3;
}
</style>
