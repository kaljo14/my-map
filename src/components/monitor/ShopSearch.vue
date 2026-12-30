<script setup lang="ts">
import { computed, ref } from 'vue'
import { tr } from '@/language'
import AppSelect from '@/components/ui/AppSelect.vue'
import DistrictSelect from '@/components/ui/DistrictSelect.vue'
import { shopSearch, shopTargets } from './shopSite'
import { wording } from '@/composables/businessEvidence'
import PlanBasics from '../sites/PlanBasics.vue'
import type { Plan } from '../sites/plan'
const plan = defineModel<Plan>('plan',{ required:true })
import type { Filters } from '@/api/monitor'

const props = defineProps<{ filters: Filters; districts: string[] }>()
const emit = defineEmits<{ apply: [filters: Filters]; facets: [] }>()
const targets = shopTargets(props.filters)
const area = ref(targets.area)
const budget = ref(targets.budget)
const district = ref(targets.district)
const tolerance = ref(targets.tolerance)
const search = computed(() => shopSearch(area.value, tolerance.value, budget.value, district.value))
function apply() {
  if (search.value) emit('apply', search.value)
}
</script>

<template>
  <form id="shop-search" :aria-label="tr('Find a shop')" @submit.prevent="apply">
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
    <details class="business-plan">
      <summary>{{ wording('Site requirements for new saves','Изисквания при запазване на нов обект') }}</summary>
      <PlanBasics v-model="plan" />
      <small>{{ wording('Applies to new sites saved here. Searches use advertised rent. Private inputs stay out of map links.', 'Важи за новите обекти, запазени тук. Търсенето е по обявен наем. Личните данни не влизат във връзките.') }}</small>
    </details>
    <small class="note"><strong v-if="search">{{ search.min }}{{ tolerance ? '–' + search.max_area : '' }} {{ tr('m²') }} · </strong>
      {{ tr('Starts a new search across all portals. Includes listings without pins. Check price ranges and VAT in each ad.') }}</small>
  </form>
</template>

<style scoped>
.business-plan {flex:1 0 100%;grid-column:1/-1}
#shop-search { display: flex; flex: 1 0 100%; gap: 12px; align-items: flex-end; flex-wrap: wrap;
  margin-bottom: 18px; padding: 20px; border-radius: 12px; border: 1px solid var(--line); background: #ffad8b08; }
#shop-search label, #shop-search > div { display: grid; gap: 5px; font-size: 12px; min-width: 0; color: var(--color-muted-light); }
#shop-search .note { flex: 1 0 100%; }
#shop-search .note strong { color: var(--ink); font-size: 13px; letter-spacing: 0; display: inline; }
#shop-search > div:last-of-type { flex: 1 1 220px; }
#shop-search :deep(.choices) { position: absolute; inset: 100% 0 auto; z-index: 4; }
#shop-search :deep(.district input) { width: 100%; }
@media (max-width: 700px) {
  #shop-search { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); padding: 12px; }
  #shop-search :is(input, .app-select) { width: 100%; max-width: none; }
  #shop-search button, #shop-search .note, #shop-search > div:last-of-type, #shop-search label:last-of-type { grid-column: 1/-1; }
}
</style>
