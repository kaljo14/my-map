<template>
  <SidebarSection ref="section" :default-open="true" :title="businessSelector ? tr('Commercial properties') : $t('analysis.settings.commercial')" icon="real_estate_agent">
    <div v-if="businessSelector" class="workspace-links">
      <button type="button" @click="$emit('intelligence')">{{ tr('Location intelligence') }} →</button>
      <button type="button" @click="showStreets">{{ wording('Pedestrian traffic', 'Пешеходен поток') }} →</button>
      <RouterLink to="/business/sites#retail-sites">{{tr('Compare saved sites')}} →</RouterLink>
    </div>
    <ToggleRow
      :label="tr(businessSelector ? 'Commercial properties for sale' : 'Properties for sale')"
      variant="sidebar"
      :model-value="store.adresLocations.showAdresLocations && store.adresLocations.sale"
      @toggle="store.toggleAdresLocations(true)"
    >
      <template #icon><span class="material-symbols-outlined">{{ businessSelector ? 'storefront' : 'apartment' }}</span></template>
    </ToggleRow>
    <ToggleRow
      :label="tr(businessSelector ? 'Commercial rentals' : 'Rentals')"
      variant="sidebar"
      :model-value="store.adresLocations.showAdresLocations && !store.adresLocations.sale"
      @toggle="store.toggleAdresLocations()"
    >
      <template #icon>
        <span class="material-symbols-outlined">real_estate_agent</span>
      </template>
    </ToggleRow>
    <ToggleRow
      v-if="businessSelector"
      :label="tr('Manual retail')"
      variant="sidebar"
      :model-value="store.retailListings.showRetailListings"
      @toggle="store.toggleRetailListings()"
    >
      <template #icon><span class="material-symbols-outlined">storefront</span></template>
    </ToggleRow>
    <div v-if="businessSelector && manual.showRetailListings" class="manual-info" role="status">
      <span v-if="manual.loading">{{ tr('Loading…') }}</span>
      <template v-else>
        <span v-if="manual.failed">{{ tr('Could not load listings.') }}</span>
        <span v-else-if="!manual.listings.length">{{ wording('No mapped entries', 'Няма записи с координати') }}</span>
        <span v-else>{{ manual.listings.length }} · {{ wording('Availability unverified', 'Наличността не е потвърдена') }}</span>
        <button type="button" @click="store.refreshRetailListings()">
          {{ manual.failed ? tr('Retry') : wording('Refresh', 'Обнови') }}
        </button>
      </template>
    </div>
    <details ref="browse" v-if="layer.showAdresLocations" :key="String(layer.sale)"
      :open="layer.browsing" @toggle="layer.browsing = ($event.currentTarget as HTMLDetailsElement).open">
      <summary>{{ tr('Browse') }} {{ store.adresLocations.sale ? tr('sales') : tr('rentals') }}</summary>
      <AddressOffers @save-offer="$emit('saveOffer',$event)" />
    </details>
    <div v-if="businessSelector" class="workspace-links">
      <RouterLink to="/business/shops">{{tr('Find a shop')}} →</RouterLink>
    </div>
  </SidebarSection>
</template>

<script setup lang="ts">
import { businessSelector } from '@/businessSelector'
import { wording } from '@/composables/businessEvidence'
import { tr } from '@/language'
import { ref, watch } from 'vue';
import SidebarSection from '../SidebarSection.vue';
import AddressOffers from './AddressOffers.vue';
import ToggleRow from '../../ui/ToggleRow.vue';
import { useLayerStore } from '@/stores/layerStore';

import type { AddressOffer } from '@/api/adresLocations'
const emit = defineEmits<{ saveOffer: [offer:AddressOffer]; intelligence: [] }>()
const store = useLayerStore();
function showStreets() {
  if (!store.intelligence.enabled.has('StreetFootfall')) store.intelligence.toggle('StreetFootfall')
  emit('intelligence')
}
const layer = store.adresLocations;
const manual = store.retailListings;
const section = ref<InstanceType<typeof SidebarSection>>();
const browse = ref<HTMLDetailsElement>();
watch(() => store.adresLocations.picked, pick => {
  if (!pick) return;
  section.value?.expand();
  if (browse.value) browse.value.open = true;
});
watch(() => store.commercialSearch.request, request => {
  if (!request) return
  section.value?.expand()
  if (browse.value) {
    browse.value.open = true
    browse.value.scrollIntoView({ block: 'nearest' })
  }
}, {flush:'post'})
</script>

<style scoped>
.workspace-links { display:flex; flex-wrap:wrap; gap: 4px 12px; padding: 6px 10px; }
.workspace-links button, .workspace-links a { display:inline-flex; align-items:center; min-height:36px; font-weight:600; color:#ffbc98; font-size:12px; cursor:pointer; padding:0; background:none; border:none; }
.manual-info { display: flex; padding: 0 10px; align-items: center; justify-content: space-between; gap: 6px; color: #d3cdc6; font-size: 12px; }
.manual-info button { border: 0; background: none; min-height: 44px; cursor: pointer; color: #ffbc98; }
summary { cursor: pointer; padding: 12px 10px; font-size: 13px; color: #dec8b6; }
</style>
