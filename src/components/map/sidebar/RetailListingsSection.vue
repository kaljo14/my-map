<template>
  <SidebarSection :title="$t('workspace.listings')" icon="storefront">
    <div class="toggle-row-group">
      <ToggleRow
        label="Retail Listings"
        variant="sidebar"
        :model-value="store.retailListings.showRetailListings"
        @toggle="store.toggleRetailListings()"
      >
        <template #icon>
          <span class="material-symbols-outlined">storefront</span>
        </template>
      </ToggleRow>

      <ToggleRow
        label="Commercial rentals"
        variant="sidebar"
        :model-value="store.adresLocations.showAdresLocations"
        @toggle="store.toggleAdresLocations()"
      >
        <template #icon>
          <span class="material-symbols-outlined">real_estate_agent</span>
        </template>
      </ToggleRow>
      <AddressOffers v-if="store.adresLocations.showAdresLocations" />
      <div v-if="store.retailListings.showRetailListings && isAuthenticated" class="layer-action-inline">
        <button class="add-listing-btn" @click="$emit('startAddListing')">
          <span class="material-symbols-outlined" style="font-size:14px;line-height:1">add</span>
          Add Listing
        </button>
      </div>
    </div>
  </SidebarSection>
</template>

<script setup lang="ts">
import AddressOffers from './AddressOffers.vue';
import SidebarSection from '../SidebarSection.vue';
import ToggleRow from '../../ui/ToggleRow.vue';
import { useLayerStore } from '@/stores/layerStore';
import { isAuthenticated } from '@/services/auth';

defineEmits<{
  (e: 'startAddListing'): void;
}>();

const store = useLayerStore();
</script>

<style scoped>
.toggle-row-group {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.layer-action-inline {
  padding: 4px 10px 6px;
}

.add-listing-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  border-radius: 7px;
  border: 1px solid rgba(13, 148, 136, 0.35);
  background: rgba(13, 148, 136, 0.1);
  color: #0d9488;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s;
}

.add-listing-btn:hover {
  background: rgba(13, 148, 136, 0.2);
  border-color: rgba(13, 148, 136, 0.5);
}
</style>
