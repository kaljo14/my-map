<template>
  <div class="retail">
    <ToggleRow
      :label="$t('analysis.settings.retailListings')"
      variant="sidebar"
      :model-value="store.retailListings.showRetailListings"
      @toggle="store.toggleRetailListings()"
    >
      <template #icon>
        <span class="material-symbols-outlined">storefront</span>
      </template>
    </ToggleRow>

    <div v-if="store.retailListings.showRetailListings && isAuthenticated" class="layer-action-inline">
      <button class="add-listing-btn" @click="$emit('startAddListing')">
        <span class="material-symbols-outlined" style="font-size:14px;line-height:1">add</span>
        Add Listing
      </button>
    </div>
    <div v-if="store.retailListings.showRetailListings" class="legend">
      <span>{{ $t('analysis.settings.exact') }}</span>
      <span>{{ $t('analysis.settings.approximate') }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import ToggleRow from '../../ui/ToggleRow.vue';
import { useLayerStore } from '@/stores/layerStore';
import { isAuthenticated } from '@/services/auth';

defineEmits<{
  (e: 'startAddListing'): void;
}>();

const store = useLayerStore();
</script>

<style scoped>
.retail { padding: 16px; }
.legend { display: flex; gap: 18px; padding: 12px 10px 0; color: #d6cdc4; font-size: 13px; }
.legend span { display: flex; align-items: center; gap: 7px; }
.legend span::before {
  content: '';
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #0d9488;
  border: 1px solid white;
}
.legend span:last-child::before {
  width: 15px;
  height: 15px;
  background: #0d948858;
  border-color: #0d9488;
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
