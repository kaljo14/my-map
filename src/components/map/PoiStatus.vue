<script setup lang="ts">
import { tr } from '@/language'
import { businessSelector } from '@/businessSelector'
import { wording } from '@/composables/businessEvidence'
import { useLayerStore } from '@/stores/layerStore'

const poi = useLayerStore().osmPois
function filter(event: Event) {
  poi.setCategory((event.target as HTMLSelectElement).value)
}
</script>

<template>
  <section class="poi-status">
    <p>{{ poi.coverage }} · © OpenStreetMap contributors</p>
    <p v-if="!businessSelector">{{ wording('Local amenities and public facilities only.', 'Само местни удобства и обществени обекти.') }}</p>
    <label>
      {{ wording('Point category', 'Вид обект') }}
      <select :value="poi.activeCategoryFilter ?? ''" @change="filter">
        <option value="">{{ wording('All types', 'Всички видове') }}</option>
        <option v-for="item in poi.filters" :key="item.key" :value="item.key">{{ item.label }}</option>
      </select>
    </label>
    <p v-if="poi.inArea">{{ wording('Only inside the drawn area', 'Само в очертаната зона') }}</p>
    <p role="status">{{ poi.status }}</p>
    <button v-if="poi.needsZoom" type="button" @click="poi.zoomIn()">{{ wording('Zoom in', 'Приближи') }}</button>
    <button v-else-if="poi.failed" type="button" @click="poi.retry()">{{ tr('Retry') }}</button>
  </section>
</template>

<style scoped>
.poi-status { color: #ced3df; font-size: 12px; line-height: 1.55; padding: 6px 12px 10px; }
select, button { background: #242730; color: white; border: 1px solid #676d78; border-radius: 6px; padding: 7px; margin: 5px 0; width: 100%; min-height: 42px; cursor: pointer; }
</style>
