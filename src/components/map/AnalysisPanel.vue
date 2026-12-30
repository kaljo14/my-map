<template>
  <div class="analysis-panel">
    <div v-show="tab === 'listings'" class="panel-scroll">
      <RetailListingsSection @intelligence="$emit('intelligence')" @save-offer="$emit('saveOffer',$event)" />
      <SidebarSection v-if="businessSelector && isAuthenticated" :title="$t('analysis.settings.admin')" icon="admin_panel_settings">
        <ToggleRow
          :label="$t('analysis.settings.addProperty')"
          variant="sidebar"
          icon="add_location_alt"
          :model-value="isAddListingMode"
          :disabled="isDrawingMode"
          @toggle="$emit('toggleAddProperty')"
        />
      </SidebarSection>
    </div>
    <div v-show="tab === 'layers'" class="panel-scroll">
      <LayerBrowser :places="businessSelector ? placeTypes : []" @toggle="$emit('togglePlaceType', $event)">
        <div v-if="businessSelector" class="intelligence-guide">
          <strong>{{ tr('Location intelligence') }}</strong>
          <p>{{ tr('Search by district or explore a layer and select a location.') }}</p>
        </div>
        <IntelligenceLayers v-if="businessSelector" />
        <DataLayersSection
          v-if="businessSelector"
          :placeTypes="placeTypes"
          :enableClustering="enableClustering"
          :groceryTagFilters="groceryTagFilters"
          @togglePlaceType="$emit('togglePlaceType', $event)"
          @toggleClustering="$emit('toggleClustering')"
          @toggleGroceryTagFilter="$emit('toggleGroceryTagFilter', $event)"
        />
        <AskingPrices />
        <SurfaceTransit />
        <ReferenceLayers />
        <InfrastructureSection />
      </LayerBrowser>
    </div>
    <div v-show="tab === 'tools'" class="panel-scroll">
      <slot />
      <SpatialToolsSection
        :isDrawingMode="isDrawingMode"
        :hasActivePolygon="hasActivePolygon"
        :pins="pins"
        :pinCount="pinCount"
        :isPinMode="isPinMode"
        :isComparisonOpen="isComparisonOpen"
        @startDrawing="$emit('startDrawing')"
        @clearPolygon="$emit('clearPolygon')"
        @togglePinMode="$emit('togglePinMode')"
        @clearComparison="$emit('clearComparison')"
        @save-site="$emit('saveSite', $event)"
        @removePin="$emit('removePin', $event)"
        @compareLocations="$emit('compareLocations')"
        @closeComparison="$emit('closeComparison')"
      />
    </div>
    <div v-show="!isMobile || tab === 'tools'" class="panel-footer">
      <MapStyleSwitcher @switch="$emit('switchBaseLayer', $event)" />
      <button v-if="isMobile" class="logout" @click="$emit('logout')">{{ $t('common.logout') }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { AddressOffer } from '@/api/adresLocations'
import { tr } from '@/language'
import { businessSelector } from '@/businessSelector'
import LayerBrowser from './LayerBrowser.vue';
import SidebarSection from './SidebarSection.vue';
import ToggleRow from '../ui/ToggleRow.vue';
import MapStyleSwitcher from './MapStyleSwitcher.vue';
import DataLayersSection from './sidebar/DataLayersSection.vue';
import RetailListingsSection from './sidebar/RetailListingsSection.vue';
import AskingPrices from './sidebar/AskingPrices.vue'
import SurfaceTransit from './sidebar/SurfaceTransit.vue'
import IntelligenceLayers from './sidebar/IntelligenceLayers.vue'
import ReferenceLayers from './sidebar/ReferenceLayers.vue'
import InfrastructureSection from './sidebar/InfrastructureSection.vue';
import SpatialToolsSection from './sidebar/SpatialToolsSection.vue';
import type { ComparisonPin } from '@/composables/useLocationComparison';
import { isAuthenticated } from '@/services/auth';

defineProps<{
  tab: 'listings' | 'layers' | 'tools';
  isMobile: boolean;
  placeTypes: Array<{ category: string; emoji: string; labelKey: string; visible: boolean; rating?: number }>;
  enableClustering: boolean;
  groceryTagFilters: string[];
  isDrawingMode: boolean;
  isAddListingMode: boolean;
  hasActivePolygon: boolean;
  pins: ComparisonPin[];
  pinCount: number;
  isPinMode: boolean;
  isComparisonOpen: boolean;
}>();

defineEmits<{
  (e: 'saveOffer', offer: AddressOffer): void;
  (e: 'intelligence'): void;
  (e: 'logout'): void;
  (e: 'togglePlaceType', category: string): void;
  (e: 'toggleClustering'): void;
  (e: 'toggleGroceryTagFilter', tag: string): void;
  (e: 'startDrawing'): void;
  (e: 'clearPolygon'): void;
  (e: 'togglePinMode'): void;
  (e: 'clearComparison'): void;
  (e: 'saveSite', pin: ComparisonPin): void;
  (e: 'removePin', id: string): void;
  (e: 'compareLocations'): void;
  (e: 'closeComparison'): void;
  (e: 'switchBaseLayer', name: string): void;
  (e: 'toggleAddProperty'): void;
}>();
</script>

<style scoped>
.intelligence-guide { color:#d5d3d4; font-size:13px; padding: 0 16px 12px; line-height:1.45; }
.intelligence-guide strong { color:#f8f6f2; font-size:14px; }
.intelligence-guide p { margin:4px 0 0; }
.analysis-panel {
  width: 100%;
  min-height: 0;
  background: #111318;
  color: #f5f0e8;
  padding: 0;
  overflow: hidden;
  border-right: 1px solid rgba(245, 240, 232, 0.07);
  display: flex;
  flex-direction: column;
}

.panel-scroll {
  flex: 1 1 auto;
  overflow-y: auto;
  min-height: 0;
}

.panel-scroll::-webkit-scrollbar { width: 5px; }
.panel-scroll::-webkit-scrollbar-track { background: transparent; }
.panel-scroll::-webkit-scrollbar-thumb {
  background: rgba(245, 240, 232, 0.15);
  border-radius: 3px;
}
.panel-scroll::-webkit-scrollbar-thumb:hover {
  background: rgba(245, 240, 232, 0.25);
}

.panel-footer {
  flex-shrink: 0;
  padding: 10px 16px;
  border-top: 1px solid rgba(245, 240, 232, 0.07);
  background: #111318;
  display: flex;
  flex-direction: row;
  gap: 8px;
}

@media (max-width: 767px), (pointer: coarse) {
  .panel-scroll { overscroll-behavior: contain; scroll-padding-block: 12px; }
  .panel-footer :deep(button) { min-height: 44px; min-width: 44px; }
  .panel-scroll :deep(.layer-cards) {
    grid-template-columns: repeat(auto-fit, minmax(136px, 1fr));
  }
  .panel-footer {
    padding: 5px 10px;
    flex-wrap: wrap;
  }
  .panel-footer button {
    min-height: 44px;
    color: #e4dbd1;
  }
  .logout {
    margin-left: auto;
    padding: 0 8px;
    border: none;
    background: transparent;
    font-size: 0.875rem;
  }
  .panel-scroll :deep(.toggle-row--sidebar),
  .panel-scroll :deep(.layer-card) {
    min-height: 44px;
    color: #d6cdc4;
  }
  .panel-scroll :deep(.section-chevron) { color: #c4b8ae; opacity: 1; }
}
.panel-scroll :deep(.toggle-row--sidebar:not(.active)),
.panel-scroll :deep(.layer-card:not(.active)),
.panel-scroll :deep(.section-title) { color: #d3d4d8; }
.panel-scroll :deep(.section-header) { min-height: 46px; }
.panel-scroll :deep(.section-icon-wrap) { background: transparent; color: #b6b9c1; }
.panel-scroll :deep(.section-chevron) { color: #ccc; opacity: 1; }
.panel-footer { align-items: center; justify-content: space-between; }
.panel-footer :deep(button) { color: #d3d4d8; }
@media (max-width: 767px), (pointer: coarse) {
  .panel-scroll :deep(button), .panel-footer :deep(button) { min-height: 44px; }
}
</style>
