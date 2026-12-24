<script setup lang="ts">
import { computed, ref } from 'vue'
import { tr } from '@/language'
import AppSelect from '@/components/ui/AppSelect.vue'
import DistrictSelect from '@/components/ui/DistrictSelect.vue'
import { shopSearch } from './shopSite'
import type { Filters } from '@/api/monitor'

const props = defineProps<{ filters: Filters; districts: string[] }>()
const emit = defineEmits<{ apply: [filters: Filters]; facets: [] }>()
const open = ref(false)
const area = ref(100)
const budget = ref(2000)
const district = ref('')
const tolerance = ref(0)
const search = computed(() => shopSearch(area.value, tolerance.value, budget.value, district.value))
function toggle() {
  open.value = !open.value
  if (open.value) {
    district.value = props.filters.district
    const min = Number(props.filters.min), max = Number(props.filters.max_area)
    const target = (min + max) / 2
    const pct = Math.round((max - min) * 50 / target)
    if (props.filters.type === 'Shop' && min > 0 && max >= min && Number.isInteger(target) && [0,10,20,30].includes(pct)) {
      area.value = target
      tolerance.value = pct
    }
    if (Number(props.filters.max) > 0) budget.value = Number(props.filters.max)
  }
}
function apply() {
  if (search.value) {
    emit('apply', search.value)
    open.value = false
  }
}
</script>

<template>
  <button type="button" class="find-shop" :aria-expanded="open" aria-controls="shop-search" @click="toggle">
    {{ tr('Find a shop') }} {{ open ? '−' : '+' }}
  </button>
  <form v-if="open" id="shop-search" @submit.prevent="apply">
    <label>{{ tr('Target area (m²)') }}<input v-model.number="area" type="number" min="1" max="100000" required /></label>
    <div><small>{{ tr('Size flexibility') }}</small>
      <AppSelect v-model="tolerance" :aria-label="tr('Size flexibility')"
        :options="[0, 10, 20, 30].map(value => ({ value, label: value ? '±' + value + '%' : tr('Exact size') }))" />
    </div>
    <label>{{ tr('Max monthly rent (€)') }}<input v-model.number="budget" type="number" min="1" max="10000000" required /></label>
    <div><small>{{ tr('Neighborhood') }}</small>
      <DistrictSelect v-model="district" :names="districts" @open="emit('facets')" />
    </div>
    <button class="primary" :disabled="!search">{{ tr('Show shops') }} →</button>
    <small class="note"><strong v-if="search">{{ search.min }}{{ tolerance ? '–' + search.max_area : '' }} {{ tr('m²') }} · </strong>
      {{ tr('Starts a new search across all portals. Includes listings without pins. Check price ranges and VAT in each ad.') }}</small>
  </form>
</template>

<style scoped>
.monitor button.find-shop { color: var(--accent); border-color: #9c6246; }
#shop-search { display: flex; flex: 1 0 100%; gap: 12px; align-items: flex-end; flex-wrap: wrap;
  padding: 16px; border-radius: 12px; border: 1px solid var(--line); background: #ffad8b08; }
#shop-search label, #shop-search > div { display: grid; gap: 5px; font-size: 12px; min-width: 0; color: var(--color-muted-light); }
#shop-search .note { flex: 1 0 100%; }
#shop-search .note strong { color: var(--ink); font-size: 13px; letter-spacing: 0; display: inline; }
#shop-search > div:last-of-type { flex: 1 1 220px; max-width: 290px; }
#shop-search :deep(.choices) { position: absolute; inset: 100% 0 auto; z-index: 4; }
@media (max-width: 700px) {
  #shop-search { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); padding: 12px; }
  #shop-search :is(input, .app-select) { width: 100%; max-width: none; }
  #shop-search button, #shop-search .note, #shop-search > div:last-of-type, #shop-search label:last-of-type { grid-column: 1/-1; }
}
</style>
