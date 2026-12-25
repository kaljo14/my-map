<template>
  <InteractiveMap />
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import '@/mapRenderer'
import { useLayerStore } from '@/stores/layerStore'

const rentals = useLayerStore()
let rentalTimer: number
function refreshRentals() {
  if (!document.hidden && rentals.adresLocations.showAdresLocations) {
    void rentals.adresLocations.refresh(rentals.mapInstance)
  }
}
onMounted(() => {
  rentalTimer = window.setInterval(refreshRentals, 180_000)
  document.addEventListener('visibilitychange', refreshRentals)
})
onUnmounted(() => {
  window.clearInterval(rentalTimer)
  document.removeEventListener('visibilitychange', refreshRentals)
})

import InteractiveMap from '@/components/InteractiveMap.vue'
</script>
