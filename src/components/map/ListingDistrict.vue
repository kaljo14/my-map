<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useLayerStore } from '@/stores/layerStore'
import { districtKey, districtOptions, type Vertex } from '@/api/districts'
import areas from '@/api/pinAreas.json' with { type: 'json' }
import tiles from '@/api/tiles'
import { pickingBuilding } from '@/composables/buildingPicker'
import DistrictSelect from '@/components/ui/DistrictSelect.vue'
import type { MapLayerMouseEvent } from 'maplibre-gl'

const store = useLayerStore()
const layer = store.adresLocations
const picking = computed({
  get: () => layer.pickingDistrict,
  set: (value: boolean) => {
    layer.pickingDistrict = value
  },
})
onMounted(() => { void layer.loadKinds() })
onBeforeUnmount(() => {
  picking.value = false
})
const warning = ref('')
function togglePicker() {
  warning.value = ''
  picking.value = !picking.value
  if (picking.value) void layer.loadKinds()
}
const id = 'listing-district'
const selected = computed(() => layer.filters.district)
const names = computed(() =>
  layer.districts.length
    ? layer.districts
    : layer.filtered.flatMap((o) => (o.neighborhood ? [o.neighborhood] : [])),
)
const lookup = computed(
  () => new Map(districtOptions(names.value).map((n) => [districtKey(n), n])),
)
// The buffered outlines are used only for camera framing. Selection and
// highlighting use the actual SofiaPlan vector tiles.
const shapes = computed(() =>
  (areas as [string, Vertex[][]][]).filter(
    ([label]) =>
      selected.value && districtKey(label) === districtKey(selected.value),
  ),
)
watch(selected, (name) => {
  picking.value = false
  warning.value = ''
  if (!name) return
  const map = store.mapInstance
  if (!map || shapes.value.length !== 1) {
    warning.value = 'No unique outline. Filtering by advertised name.'
    return
  }
  const points = shapes.value[0]![1][0]!
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1])
  map.fitBounds(
    [
      [Math.min(...xs), Math.min(...ys)],
      [Math.max(...xs), Math.max(...ys)],
    ],
    { padding: 24, maxZoom: 14, duration: 450 },
  )
})
watch(
  [() => store.mapInstance, picking, selected],
  ([map, active, name], _, cleanup) => {
    if (!map || (!active && !name)) return
    function mount() {
      if (!map || map.getLayer(id)) return
      const source = 'sofiaplan_neighborhoods_tiles'
      map.addSource(id, {
        type: 'vector',
        tiles: [tiles.getSofiaPlanNeighborhoodsTileUrlTemplate()],
        maxzoom: 14,
      })
      const base = { source: id, 'source-layer': source }
      const label = shapes.value.length === 1 ? shapes.value[0]![0] : ''
      map.addLayer({
        ...base,
        id,
        type: 'fill',
        paint: {
          'fill-color': '#ee794f',
          'fill-opacity': [
            'case',
            ['==', ['get', 'label'], label],
            0.27,
            active ? 0.09 : 0,
          ],
        },
      })
      map.addLayer({
        ...base,
        id: id + '-edge',
        type: 'line',
        paint: {
          'line-color': '#dc6439',
          'line-width': [
            'case',
            ['==', ['get', 'label'], label],
            3,
            active ? 1 : 0,
          ],
        },
      })
      if (active)
        map.addLayer({
          ...base,
          id: id + '-name',
          type: 'symbol',
          layout: {
            'text-field': ['get', 'label'],
            'text-size': 12,
          },
          paint: {
            'text-color': '#522410',
            'text-halo-color': 'white',
            'text-halo-width': 1.5,
          },
        })
    }
    function click(e: MapLayerMouseEvent) {
      if (!active || !map || pickingBuilding(map)) return
      const label = e.features?.[0]?.properties?.label
      if (!label) return
      const district = lookup.value.get(districtKey(label))
      if (!district) {
        warning.value =
          'No matching listings for ' +
          label +
          '. Try another area or search by name.'
        return
      }
      warning.value = ''
      layer.filters.district = district
      picking.value = false
    }
    if (map.isStyleLoaded() || map.getSource('adres-locations')) mount()
    function tileError(e: { sourceId?: string }) {
      if (e.sourceId === id)
        warning.value = 'Boundaries unavailable. Search by name instead.'
    }
    map.on('error', tileError)
    map.on('style.load', mount)
    map.on('click', id, click)
    cleanup(() => {
      map.off('error', tileError)
      map.off('style.load', mount)
      map.off('click', id, click)
      for (const key of [id + '-name', id + '-edge', id])
        if (map.getLayer(key)) map.removeLayer(key)
      if (map.getSource(id)) map.removeSource(id)
    })
  },
  { immediate: true },
)
</script>
<template>
  <div class="district-tools">
    <DistrictSelect
      v-model="layer.filters.district"
      :names="names"
      @open="layer.loadKinds"
    />
    <button
      :aria-pressed="picking"
      @click="togglePicker"
    >
      {{ picking ? 'Cancel' : 'Pick on map' }}
    </button>
  </div>
  <p v-if="warning || picking" role="status">
    {{ warning || 'Click inside a neighborhood to filter listings.' }}
  </p>
  <details v-if="selected && layer.sale">
    <summary>Explore access, zoning and flood risk</summary>
    <div class="overlays">
      <button
        :aria-pressed="store.sofiaPlan.showMetroCatchments"
        @click="store.toggleMetroCatchments()"
      >
        Metro access
      </button>
      <button
        :aria-pressed="store.sofiaPlan.showZoning"
        @click="store.toggleZoning()"
      >
        Zoning
      </button>
      <button
        :aria-pressed="store.sofiaPlan.showDevelopmentPotential"
        @click="store.toggleDevelopmentPotential()"
      >
        Development potential
      </button>
      <button
        :aria-pressed="store.sofiaPlan.showFloodRiskHigh"
        @click="store.toggleFloodRiskHigh()"
      >
        High probability flooding
      </button>
    </div>
    <small
      >SofiaPlan layers cover the map. A blank area can mean missing data. Check
      the exact building before drawing conclusions.</small
    >
  </details>
</template>
<style scoped>
details {
  margin: 8px 0;
}
summary {
  cursor: pointer;
}
.overlays {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
  margin: 6px 0;
}
.district-tools {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 5px;
  margin-top: 8px;
}
button {
  border: 1px solid #62524a;
  color: #ffb194;
  border-radius: 7px;
  padding: 8px;
}
button[aria-pressed='true'] {
  background: #62311f;
}
p {
  padding-top: 5px;
  color: #ffb194;
}
</style>
