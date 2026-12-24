<template>
  <SidebarSection :title="tr('Transport & Accessibility')" :default-open="false" icon="directions_transit">
    <div class="toggle-row-group">
      <ToggleRow
        skip-index :label="tr('Show All Layers')"
        variant="sidebar"
        :model-value="store.transport.showAnyTransport"
        @toggle="store.toggleAllTransport()"
      >
        <template #icon><span class="material-symbols-outlined">layers</span></template>
      </ToggleRow>

      <ToggleRow :label="tr('Transit Access (Planning Zone)')" variant="sidebar" :model-value="store.transport.showTransitAccessGe" @toggle="store.toggleTransitAccessGe()">
        <template #icon><span class="material-symbols-outlined">directions_transit</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('PT Access (by District)')" variant="sidebar" :model-value="store.transport.showTransitAccessDistrict" @toggle="store.toggleTransitAccessDistrict()">
        <template #icon><span class="material-symbols-outlined">map</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Metro · 800 m (historical)')" variant="sidebar" :model-value="store.transport.showMetroAccess800m" @toggle="store.toggleMetroAccess800m()">
        <template #icon><span class="material-symbols-outlined">train</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Metro · 1,200 m (historical)')" variant="sidebar" :model-value="store.transport.showMetroAccess1200m" @toggle="store.toggleMetroAccess1200m()">
        <template #icon><span class="material-symbols-outlined">train</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Bus Lines')" variant="sidebar" :model-value="store.transport.showBusLines" @toggle="store.toggleBusLines()">
        <template #icon><span class="material-symbols-outlined">directions_bus</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Bus Lines (alt)')" variant="sidebar" :model-value="store.transport.showBusLinesAlt" @toggle="store.toggleBusLinesAlt()">
        <template #icon><span class="material-symbols-outlined">directions_bus</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Trolleybus Lines')" variant="sidebar" :model-value="store.transport.showTrolleybusLines" @toggle="store.toggleTrolleybusLines()">
        <template #icon><span class="material-symbols-outlined">electric_bolt</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Tram Lines')" variant="sidebar" :model-value="store.transport.showTramLines" @toggle="store.toggleTramLines()">
        <template #icon><span class="material-symbols-outlined">tram</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Tram Lines (alt)')" variant="sidebar" :model-value="store.transport.showTramLinesAlt" @toggle="store.toggleTramLinesAlt()">
        <template #icon><span class="material-symbols-outlined">tram</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Railway Stations')" variant="sidebar" :model-value="store.transport.showRailwayStations" @toggle="store.toggleRailwayStations()">
        <template #icon><span class="material-symbols-outlined">directions_railway</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Cycling Network')" variant="sidebar" :model-value="store.transport.showCyclingNetwork" @toggle="store.toggleCyclingNetwork()">
        <template #icon><span class="material-symbols-outlined">pedal_bike</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Cycling Network (alt)')" variant="sidebar" :model-value="store.transport.showCyclingNetworkAlt" @toggle="store.toggleCyclingNetworkAlt()">
        <template #icon><span class="material-symbols-outlined">pedal_bike</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Planned Cycling')" variant="sidebar" :model-value="store.transport.showCyclingPlanned" @toggle="store.toggleCyclingPlanned()">
        <template #icon><span class="material-symbols-outlined">route</span></template>
      </ToggleRow>
    </div>
  </SidebarSection>
</template>

<script setup lang="ts">
import { tr } from '@/language'
import SidebarSection from '../SidebarSection.vue';
import ToggleRow from '../../ui/ToggleRow.vue';
import { useLayerStore } from '@/stores/layerStore';

const store = useLayerStore();
</script>

<style scoped>
.toggle-row-group {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
</style>
