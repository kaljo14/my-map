<template>
  <SidebarSection :title="tr('SofiaPlan')" :default-open="false" icon="location_city">
    <div class="toggle-row-group">
      <ToggleRow
        skip-index :label="tr('Show All Layers')"
        variant="sidebar"
        :model-value="store.sofiaPlan.showAnySofiaPlan"
        @toggle="store.toggleAllSofiaPlan()"
      >
        <template #icon><span class="material-symbols-outlined">layers</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Urban Zoning')" variant="sidebar" :model-value="store.sofiaPlan.showZoning" @toggle="store.toggleZoning()">
        <template #icon><span class="material-symbols-outlined">domain</span></template>
      </ToggleRow>
      <CheckboxGroup
        v-if="store.sofiaPlan.showZoning"
        :items="store.sofiaPlan.zoningCategoryItems"
        :checked-items="store.sofiaPlan.activeZoningCategories"
        @change="store.toggleZoningCategory($event)"
      />
      <ToggleRow :label="tr('Income Levels')" variant="sidebar" :model-value="store.sofiaPlan.showIncome" @toggle="store.toggleIncome()">
        <template #icon><span class="material-symbols-outlined">payments</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Property Prices')" variant="sidebar" :model-value="store.sofiaPlan.showPropertyPrices" @toggle="store.togglePropertyPrices()">
        <template #icon><span class="material-symbols-outlined">real_estate_agent</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Historical metro zones')" variant="sidebar" :model-value="store.sofiaPlan.showMetroCatchments" @toggle="store.toggleMetroCatchments()">
        <template #icon><span class="material-symbols-outlined">train</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Pedestrian Syntax')" variant="sidebar" :model-value="store.sofiaPlan.showPedestrianSyntax" @toggle="store.togglePedestrianSyntax()">
        <template #icon><span class="material-symbols-outlined">schema</span></template>
      </ToggleRow>
      <div v-if="store.sofiaPlan.showPedestrianSyntax" style="padding:6px 12px 10px 36px">
        <NeighborhoodPicker
          :neighborhoods="store.sofiaPlan.neighborhoodNames"
          :model-value="store.sofiaPlan.selectedPedestrianNeighborhoods"
          @update:model-value="store.selectPedestrianNeighborhood($event)"
          style="margin-bottom:8px"
        />
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
          <span style="font-size:11px;color:#64748b">{{ tr('Min rank within neighbourhood') }}</span>
          <span style="font-size:11px;font-weight:600;color:#f46d43">
            {{ store.sofiaPlan.pedestrianSyntaxThreshold === 0 ? tr('All') : `${tr('top')} ${100 - store.sofiaPlan.pedestrianSyntaxThreshold}%` }}
          </span>
        </div>
        <input
          type="range"
          :min="0"
          :max="95"
          :step="5"
          :value="store.sofiaPlan.pedestrianSyntaxThreshold"
          @input="store.setPedestrianSyntaxThreshold(Number(($event.target as HTMLInputElement).value))"
          style="width:100%;accent-color:#f46d43"
        />
        <div style="display:flex;justify-content:space-between;font-size:10px;color:#94a3b8;margin-top:2px">
          <span>{{ tr('All streets') }}</span>
          <span>{{ tr('Best only') }}</span>
        </div>
      </div>
      <ToggleRow :label="tr('Population Density')" variant="sidebar" :model-value="store.sofiaPlan.showSofiaPlanPopulation" @toggle="store.toggleSofiaPlanPopulation()">
        <template #icon><span class="material-symbols-outlined">group</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Business Turnover')" variant="sidebar" :model-value="store.sofiaPlan.showBusinessTurnover" @toggle="store.toggleBusinessTurnover()">
        <template #icon><span class="material-symbols-outlined">storefront</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Development Potential')" variant="sidebar" :model-value="store.sofiaPlan.showDevelopmentPotential" @toggle="store.toggleDevelopmentPotential()">
        <template #icon><span class="material-symbols-outlined">construction</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Zoning Parameters')" variant="sidebar" :model-value="store.sofiaPlan.showZoningParams" @toggle="store.toggleZoningParams()">
        <template #icon><span class="material-symbols-outlined">rule</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Neighborhoods')" variant="sidebar" :model-value="store.sofiaPlan.showNeighborhoods" @toggle="store.toggleNeighborhoods()">
        <template #icon><span class="material-symbols-outlined">location_city</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Census Addresses')" variant="sidebar" :model-value="store.sofiaPlan.showCensusAddresses" @toggle="store.toggleCensusAddresses()">
        <template #icon><span class="material-symbols-outlined">home</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Demographic Forecast')" variant="sidebar" :model-value="store.sofiaPlan.showDemographicForecast" @toggle="store.toggleDemographicForecast()">
        <template #icon><span class="material-symbols-outlined">trending_up</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Forecast (Planning Unit)')" variant="sidebar" :model-value="store.sofiaPlan.showDemographicForecastGe" @toggle="store.toggleDemographicForecastGe()">
        <template #icon><span class="material-symbols-outlined">area_chart</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Population Potential')" variant="sidebar" :model-value="store.sofiaPlan.showPopulationPotential" @toggle="store.togglePopulationPotential()">
        <template #icon><span class="material-symbols-outlined">groups</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Residential Load')" variant="sidebar" :model-value="store.sofiaPlan.showResidentialLoad" @toggle="store.toggleResidentialLoad()">
        <template #icon><span class="material-symbols-outlined">apartment</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Health Service Concentration')" variant="sidebar" :model-value="store.sofiaPlan.showHealthServiceConcentration" @toggle="store.toggleHealthServiceConcentration()">
        <template #icon><span class="material-symbols-outlined">medical_services</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Health Infrastructure Concentration')" variant="sidebar" :model-value="store.sofiaPlan.showHealthInfrastructureConcentration" @toggle="store.toggleHealthInfrastructureConcentration()">
        <template #icon><span class="material-symbols-outlined">local_hospital</span></template>
      </ToggleRow>
      <div class="ge-subsection-header flood-risk-header">
        {{ tr('Flood Risk') }}
      </div>
      <ToggleRow :label="tr('Low Probability')" variant="sidebar" :model-value="store.sofiaPlan.showFloodRiskLow" @toggle="store.toggleFloodRiskLow()">
        <template #icon><span class="material-symbols-outlined" style="color:#93c4e8">water_drop</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Medium Probability')" variant="sidebar" :model-value="store.sofiaPlan.showFloodRiskMedium" @toggle="store.toggleFloodRiskMedium()">
        <template #icon><span class="material-symbols-outlined" style="color:#2e75b6">water</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('High Probability')" variant="sidebar" :model-value="store.sofiaPlan.showFloodRiskHigh" @toggle="store.toggleFloodRiskHigh()">
        <template #icon><span class="material-symbols-outlined" style="color:#1f3864">flood</span></template>
      </ToggleRow>
      <div class="ge-subsection-header">
        {{ tr('Buildings & Morphology (Planning Unit)') }}
      </div>
      <ToggleRow :label="tr('Building Density')" variant="sidebar" :model-value="store.sofiaPlan.showBuildingDensityGe" @toggle="store.toggleBuildingDensityGe()">
        <template #icon><span class="material-symbols-outlined">density_medium</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Building Footprint')" variant="sidebar" :model-value="store.sofiaPlan.showBuildingFootprintGe" @toggle="store.toggleBuildingFootprintGe()">
        <template #icon><span class="material-symbols-outlined">square_foot</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Residential Typology')" variant="sidebar" :model-value="store.sofiaPlan.showResidentialTypologyGe" @toggle="store.toggleResidentialTypologyGe()">
        <template #icon><span class="material-symbols-outlined">holiday_village</span></template>
      </ToggleRow>
      <ToggleRow :label="tr('Urban Morphology')" variant="sidebar" :model-value="store.sofiaPlan.showUrbanMorphologyGe" @toggle="store.toggleUrbanMorphologyGe()">
        <template #icon><span class="material-symbols-outlined">map</span></template>
      </ToggleRow>
    </div>
  </SidebarSection>
</template>

<script setup lang="ts">
import { tr } from '@/language'
import SidebarSection from '../SidebarSection.vue';
import ToggleRow from '../../ui/ToggleRow.vue';
import CheckboxGroup from '../../ui/CheckboxGroup.vue';
import NeighborhoodPicker from '../../ui/NeighborhoodPicker.vue';
import { useLayerStore } from '@/stores/layerStore';

const store = useLayerStore();
</script>

<style scoped>
.toggle-row-group {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.ge-subsection-header {
  margin: 10px 0 6px 0;
  padding: 6px 0 4px 0;
  border-top: 1px solid rgba(245, 240, 232, 0.08);
  font-size: 10px;
  font-weight: 600;
  color: #8a7e72;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}
</style>
