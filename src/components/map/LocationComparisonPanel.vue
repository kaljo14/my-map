<script setup lang="ts">
import { retailPreview } from '@/retailPreview'
import MetroNearby from '@/components/MetroNearby.vue'
import { computed } from 'vue'
import { regionalLocale, tr } from '@/language'
import { compareCategory, type ComparisonCategory, type ComparisonPin } from '@/composables/useLocationComparison'
import { distance } from '@/composables/buildingPicker'
import PanelHeader from '@/components/ui/PanelHeader.vue'

const props = defineProps<{ pins: ComparisonPin[]; categories: ComparisonCategory[] }>()
defineEmits<{ saveSite: [pin: ComparisonPin]; close: []; retry: [] }>()

const labels: Record<string, string> = {
  'grocery store': 'Grocery stores', barbershop: 'Barbershops', gym: 'Gyms', carwash: 'Car washes',
}
const rows = computed(() => props.categories.map(category => ({
  label: labels[category.config.category] ?? category.config.category,
  ...compareCategory(category, props.pins),
})))
const calendar = computed(() => new Intl.DateTimeFormat(regionalLocale.value, {
  timeZone: 'Europe/Sofia', dateStyle: 'medium',
}))
function observedAt(at: number) {
  return Number.isFinite(at) ? calendar.value.format(at) : tr('Date unknown')
}
function lengthLabel(metres: number) {
  return Math.round(metres).toLocaleString(regionalLocale.value) + ' ' + tr('m')
}
</script>

<template>
  <section class="comparison-panel" :aria-label="tr('Location Comparison')">
    <PanelHeader :title="tr('Location Comparison')" @close="$emit('close')" />
    <div class="panel-body">
      <table>
        <caption>{{ tr('Businesses within 500 m') }}</caption>
        <thead>
          <tr>
            <th scope="col">{{ tr('Category') }}</th>
            <th v-for="pin in pins" :key="pin.id" scope="col">
              <span class="badge" :aria-label="tr('Pin') + ' ' + pin.index">{{ pin.index }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.label">
            <th scope="row">
              {{ tr(row.label) }}
              <small v-if="row.status === 'ready'">{{ observedAt(row.latest) }}</small>
            </th>
            <template v-if="row.status === 'ready'">
              <td v-for="(matches, i) in row.nearby" :key="i">{{ matches.length }}</td>
            </template>
            <td v-else :colspan="pins.length" class="status">{{ tr(row.status) }}</td>
          </tr>
        </tbody>
      </table>
      <button v-if="rows.some(row => row.status === 'Failed')" type="button" @click="$emit('retry')">
        {{ tr('Retry') }}
      </button>
      <p>{{ tr('Source · Lonctus records marked operational, across all map filters. Dates show the latest record per category. Coverage may be incomplete.') }}</p>
      <p>{{ tr('Distances are straight-line estimates. Expand a pin for names and observation dates.') }}</p>
      <details v-for="(pin, i) in pins" :key="pin.id">
        <summary>
          <strong>{{ tr('Pin') }} {{ pin.index }}</strong>
          <span>{{ pin.lat.toFixed(5) }}, {{ pin.lng.toFixed(5) }}</span>
          <small v-if="i > 0 && pins[0]">{{ tr('Distance from pin 1') }} · {{ lengthLabel(distance(pins[0], pin)) }}</small>
        </summary>
        <button v-if="retailPreview" @click="$emit('saveSite', pin)">{{ tr('Save as site') }}</button>
        <MetroNearby :pin="pin" />
        <template v-for="row in rows" :key="row.label">
          <div v-if="row.status === 'ready' && row.nearby[i]?.length" class="group">
            <h3>{{ tr(row.label) }}</h3>
            <div v-for="match in row.nearby[i]" :key="match.place.place_id" class="place">
              <span>{{ match.place.name }}</span>
              <strong>{{ lengthLabel(match.metres) }}</strong>
              <small>{{ observedAt(Date.parse(match.place.scraped_at ?? '')) }}</small>
            </div>
          </div>
        </template>
        <p v-if="!rows.some(row => row.status === 'ready' && row.nearby[i]?.length)">
          {{ tr('No nearby records to display.') }}
        </p>
      </details>
    </div>
  </section>
</template>

<style scoped>
.comparison-panel {
  position: absolute;
  inset: 16px 16px 16px auto;
  width: 362px;
  max-width: calc(100% - 72px);
  z-index: 1500;
  background: #141615fa;
  color: #f5f0e8;
  border: 1px solid #ffffff20;
  border-radius: 14px;
  box-shadow: 0 8px 32px #0006;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font: 14px/1.45 system-ui, sans-serif;
  font-variant-numeric: tabular-nums;
}
.panel-body { overflow: auto; padding: 14px; }
button { min-height: 44px; padding: 0 12px; color: #ffad8b; cursor: pointer; }
table { width: 100%; border-collapse: collapse; }
caption { text-align: left; font-weight: 650; margin-bottom: 6px; }
th, td { padding: 8px 2px; text-align: center; border-bottom: 1px solid #ffffff1a; }
th:first-child { text-align: left; font-size: 13px; font-weight: 500; overflow-wrap: anywhere; }
th small { display: block; }
td { font-weight: 650; }
.badge { display: inline-block; width: 24px; line-height: 24px; border-radius: 50%; color: #141615; }
th:nth-child(2) .badge { background: #d97757; }
th:nth-child(3) .badge { background: #10b981; }
th:nth-child(4) .badge { background: #f59e0b; }
th:nth-child(5) .badge { background: #d98b71; }
th:nth-child(6) .badge { background: #c4b8ae; }
p, small, .status { color: #c0beb9; font-size: 12px; font-weight: 400; }
p { margin: 10px 0; }
details { border: 1px solid #ffffff20; border-radius: 10px; padding: 0 10px; margin-top: 8px; }
summary { cursor: pointer; padding: 12px 0; }
summary span { color: #dad6d1; font-size: 12px; margin-left: 8px; }
summary small { display: block; margin-top: 2px; }
.group { margin-bottom: 12px; }
h3 { font-size: 13px; color: #ffad8b; margin: 0; }
.place { display: grid; grid-template-columns: 1fr auto; gap: 0 8px; padding: 6px 0; border-top: 1px solid #ffffff15; }
.place span { overflow-wrap: anywhere; }
@media (max-width: 767px), (pointer: coarse) {
  .comparison-panel { max-width: calc(100% - 16px); }
  .comparison-panel :deep(.close-btn) { width: 44px; height: 44px; }
  .comparison-panel :deep(.panel-header) { padding: 4px 8px 4px 14px; }
}
</style>
