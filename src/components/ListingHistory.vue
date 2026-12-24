<script setup lang="ts">
import { tr } from '@/language'
import { areaLabel, rentLabel, sofiaDate, type RentPoint } from '@/api/adresLocations'
import MapLoader from '@/components/ui/MapLoader.vue'

defineProps<{ label: string; history?: RentPoint[]; sale: boolean; loading: boolean; error: boolean }>()
const emit = defineEmits<{ load: [] }>()
function expand(event: Event) {
  if ((event.currentTarget as HTMLDetailsElement).open) emit('load')
}
</script>

<template>
  <details @toggle="expand">
    <summary>{{ tr(label) }}</summary>
    <div v-for="point in history" :key="point.observed_at + ':' + point.baseline">
      <time :datetime="point.observed_at">{{ sofiaDate(point.observed_at) }} {{ point.baseline ? tr('· Snapshot') : '' }}</time>
      <span>{{ rentLabel(point, sale) }}
        <template v-if="point.area_sqm"> · {{ areaLabel(point) }}</template>
        <template v-if="point.price_per_sqm != null"> · €{{ point.price_per_sqm }}{{ tr('/m²') }}</template>
        <template v-if="point.vat && point.vat !== 'unknown'"> {{ tr('· VAT') }} {{ tr(point.vat) }}</template>
      </span>
    </div>
    <small v-if="history">{{ history.length ? tr('First observations and changes · Sofia time') : tr('No price history recorded.') }}</small>
    <MapLoader v-else-if="loading" variant="inline" :label="$t('loading.history')" />
    <template v-else>
      <small v-if="error" role="status">{{ tr('Could not load price history.') }}</small>
      <button @click="emit('load')">{{ error ? tr('Retry') : tr('Load price history') }}</button>
    </template>
  </details>
</template>

<style scoped>
summary { cursor: pointer; padding: 5px 0; font-weight: 600; }
div { display: grid; border-left: 2px solid #705446; padding-left: 8px; margin: 4px 0; }
time, small { font-size: .92em; opacity: .85; }
button { display: block; text-decoration: underline; }
@media (max-width: 767px), (pointer: coarse) {
  summary, button { min-height: 44px; padding: 12px 0; }
}
</style>
