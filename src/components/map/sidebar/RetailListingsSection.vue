<template>
  <SidebarSection ref="section" :default-open="true" :title="$t('analysis.settings.commercial')" icon="real_estate_agent">
    <ToggleRow
      :label="tr('Rentals')"
      variant="sidebar"
      :model-value="store.adresLocations.showAdresLocations && !store.adresLocations.sale"
      @toggle="store.toggleAdresLocations()"
    >
      <template #icon>
        <span class="material-symbols-outlined">real_estate_agent</span>
      </template>
    </ToggleRow>
    <ToggleRow
      :label="tr('Properties for sale')"
      variant="sidebar"
      :model-value="store.adresLocations.showAdresLocations && store.adresLocations.sale"
      @toggle="store.toggleAdresLocations(true)"
    >
      <template #icon><span class="material-symbols-outlined">apartment</span></template>
    </ToggleRow>
    <ToggleRow
      :label="tr('Manual retail')"
      variant="sidebar"
      :model-value="store.retailListings.showRetailListings"
      @toggle="store.toggleRetailListings()"
    >
      <template #icon><span class="material-symbols-outlined">storefront</span></template>
    </ToggleRow>
    <details ref="browse" v-if="layer.showAdresLocations" :key="String(layer.sale)"
      :open="layer.browsing" @toggle="layer.browsing = ($event.currentTarget as HTMLDetailsElement).open">
      <summary>{{ tr('Browse') }} {{ store.adresLocations.sale ? tr('sales') : tr('rentals') }}</summary>
      <AddressOffers />
    </details>
  </SidebarSection>
</template>

<script setup lang="ts">
import { tr } from '@/language'
import { ref, watch } from 'vue';
import SidebarSection from '../SidebarSection.vue';
import AddressOffers from './AddressOffers.vue';
import ToggleRow from '../../ui/ToggleRow.vue';
import { useLayerStore } from '@/stores/layerStore';

const store = useLayerStore();
const layer = store.adresLocations;
const section = ref<InstanceType<typeof SidebarSection>>();
const browse = ref<HTMLDetailsElement>();
watch(() => store.adresLocations.picked, pick => {
  if (!pick) return;
  section.value?.expand();
  if (browse.value) browse.value.open = true;
});
</script>

<style scoped>
summary { cursor: pointer; padding: 12px 10px; font-size: 13px; color: #dec8b6; }
</style>
