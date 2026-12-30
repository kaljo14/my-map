<template>
  <div class="map-container">
    <AppHeader @help="startTour">
      <GeocodingSearch :map-instance="mapInstance" />
    </AppHeader>

    <div class="content-wrapper">
      <MapDock ref="dock" v-model:tab="panel" v-model="isSidebarOpen" :mobile="isMobile" v-slot="{ tab }">
        <AnalysisPanel
          :tab="tab"
          @logout="logout"
          :isMobile="isMobile"
          :placeTypes="placeTypesForPanel"
          :enableClustering="enableClustering"
          :groceryTagFilters="groceryTagFilters"
          :isDrawingMode="isDrawingMode"
          :isAddListingMode="isAddListingMode"
          :hasActivePolygon="!!activePolygon"
          :pins="comparisonPins"
          :pinCount="comparisonPinCount"
          :isPinMode="isPinMode"
          :isComparisonOpen="isComparisonOpen"
          @togglePlaceType="toggleVisible"
          @toggleClustering="enableClustering = !enableClustering"
          @toggleGroceryTagFilter="toggleGroceryTagFilter"
          @startDrawing="beginDrawing"
          @clearPolygon="clearPolygon"
          @togglePinMode="beginPins"
          @clearComparison="clearComparison"
          @intelligence="panel='layers'"
          @save-offer="openOfferSite"
          @save-site="siteBook?.open({ point: $event })"
          @removePin="removeComparisonPin"
          @compareLocations="compare"
          @closeComparison="closeComparison"
          @switchBaseLayer="onSwitchBaseLayer"
          @toggleAddProperty="isAddListingMode ? cancelAddListing() : startAddListing()"
        >
          <button v-if="canPickBuilding && !picking" class="choose-building" @click="picking = true; isSidebarOpen = false">
            <span class="material-symbols-outlined">domain</span> {{ $t('workspace.building') }}
          </button>
        </AnalysisPanel>
      </MapDock>

      <MapNotices v-if="readyMap && (!isMobile || !isSidebarOpen)" :class="{ shifted: isSidebarOpen }" @prices="panel='layers'; isSidebarOpen=true" />
      <ParkingPopup v-if="layerStore.parking.detail" :detail="layerStore.parking.detail" />
      <MetroServicePopup v-if="metroDetail" :detail="metroDetail" />

      <!-- Map -->
      <div class="map-wrapper" :class="{ 'drawing-cursor': isDrawingMode, 'pin-cursor': isPinMode, 'listing-cursor': isAddListingMode }">

        <BuildingPicker v-if="picking && readyMap && canPickBuilding" v-show="!isSidebarOpen" ref="picker" :map="readyMap" :places="nearbyPlaces"
          @close="picking = false; layerStore.adresLocations.inspect()" @retail="addAtBuilding" />

        <div v-if="businessSelector && !isSidebarOpen && !isComparisonOpen && (isPinMode || (isAddListingMode && !showListingModal))" class="mode-bar">
          <template v-if="isPinMode">
            {{ $t('workspace.pins') }} {{ comparisonPinCount }}/5
            <button v-if="businessSelector && comparisonPins.length === 1" @click="siteBook?.open({point: comparisonPins[0]})">{{ tr('Save as site') }}</button>
            <button v-if="comparisonPinCount >= 2" @click="compare">{{ $t('workspace.compare') }}</button>
            <button @click="togglePinMode">{{ $t('workspace.done') }}</button>
          </template>
          <template v-else>
            {{ $t('workspace.pick') }}
            <button @click="cancelAddListing">{{ $t('common.cancel') }}</button>
          </template>
        </div>

        <PolygonControls
          v-if="isDrawingMode && !isSidebarOpen"
          :vertexCount="drawingVertices.length"
          @undo="drawingVertices = drawingVertices.slice(0, -1)"
          @finish="finishDrawing"
          @clear="clearPolygon"
        />

        <!-- Drawing mode overlay -->
        <div v-if="isDrawingMode" class="drawing-overlay"></div>

        <!-- MapLibre container -->
        <div ref="mapContainer" class="map-div" :inert="!readyMap" :class="{ 'map-dark': isDarkMap }"></div>

        <MapLoader v-if="!hasScreenLoader && !readyMap && !mapFailed" variant="cover" :label="$t('loading.map')" />
        <div v-else-if="mapFailed" class="map-loader map-loader--cover" role="alert">
          <p class="map-loader__label">{{ $t('loading.mapFailed') }}</p>
          <button type="button" @click="loadMap">{{ $t('loading.retry') }}</button>
        </div>
        <MapLoader v-else-if="styleLoading" class="map-style-loading" variant="inline"
          :label="$t('loading.mapStyle')" />

        <!-- Area Analysis Panel — floats over map when polygon is active -->
        <AreaAnalysisPanel
          v-if="activePolygon && !isDrawingMode"
          v-show="!isComparisonOpen && !isSidebarOpen && !isPinMode && !isAddListingMode"
          :stats="areaStats"
          @clear="clearPolygon"
        />

        <!-- Location Comparison Panel — floats over map -->
        <LocationComparisonPanel
          v-if="businessSelector && isComparisonOpen" v-show="!isSidebarOpen"
          :pins="comparisonPins"
          :categories="placeInstances"
          @save-site="siteBook?.open({ point: $event })"
          @retry="retryComparisonPlaces"
          @close="closeComparison"
        />
      </div>
    </div>

    <SiteWorkspace v-if="businessSelector" ref="siteBook" />
    <!-- Add Shop Modal -->
    <ShopModal v-if="businessSelector"
      :show="showShopModal"
      v-model="newShopName"
      @cancel="cancelAddShop"
      @save="saveShop"
    />

    <!-- Add Retail Listing Modal -->
    <RetailListingModal v-if="businessSelector"
      :show="showListingModal"
      :from-building="listingBuilding"
      :initial-address="listingAddress"
      @close="cancelAddListing"
      @save="saveListing"
    />

    <!-- Delete Confirmation Modal -->
    <DeleteConfirmModal v-if="businessSelector"
      :show="showDeleteConfirm"
      :shopName="shopToDelete?.name"
      @confirm="deleteBarbershop"
      @cancel="cancelDelete"
    />

  </div>
</template>

<script setup lang="ts">
import MapNotices from './map/MapNotices.vue'
import { setupHits } from '@/composables/mapHits'

import { businessSelector } from '@/businessSelector'
import { tr } from '@/language'
import SiteWorkspace from './sites/SiteWorkspace.vue'
import { fromListing, fromOffer } from './sites/site'
import { useShopSites } from './monitor/useShopSites'
import type { AddressOffer } from '@/api/adresLocations'
import { driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import { useRoute } from 'vue-router';
import { field, readPoints } from '@/api/monitorLink';
import { nextTick, inject, watch, ref, shallowRef, computed, onMounted, onBeforeUnmount } from 'vue';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { getActivePinia } from 'pinia';

import auth from '@/services/auth';

// Composables
import { useMapInstance } from '@/composables/useMapInstance';
import { useMobileDetection } from '@/composables/useMobileDetection';
import { usePlacesManager } from '@/composables/usePlacesManager';
import { useShopManagement } from '@/composables/useShopManagement';
import { useRetailListingManagement } from '@/composables/useRetailListingManagement';
import { initDeckOverlay } from '@/composables/useDeckOverlay';
import { usePlacesDeckLayer } from '@/composables/usePlacesDeckLayer';
import { useLocationComparison } from '@/composables/useLocationComparison';
import { usePolygonDrawing } from '@/composables/usePolygonDrawing';
import { useMapMarkers } from '@/composables/useMapMarkers';
import { useLayerStore } from '@/stores/layerStore';

// Components
import BuildingPicker from './map/BuildingPicker.vue';
import type { Location } from '@/composables/buildingPicker';
import MapDock from './map/MapDock.vue';
import ParkingPopup from './map/ParkingPopup.vue';
import MetroServicePopup from './map/MetroServicePopup.vue';
import AnalysisPanel from './map/AnalysisPanel.vue';
import ShopModal from './map/ShopModal.vue';
import RetailListingModal from './map/RetailListingModal.vue';
import DeleteConfirmModal from './map/DeleteConfirmModal.vue';
import AppHeader from './map/AppHeader.vue';
import LocationComparisonPanel from './map/LocationComparisonPanel.vue';
import AreaAnalysisPanel from './map/AreaAnalysisPanel.vue';
import PolygonControls from './map/PolygonControls.vue';
import GeocodingSearch from './map/GeocodingSearch.vue';
import { mapSettledKey } from '@/screenLoader';
import MapLoader from './ui/MapLoader.vue';
import { useMapLink } from '@/composables/useMapLink';
import { isDarkMap } from '@/stores/mapConfig';

const { logout } = auth;

const mapContainer = ref<HTMLElement | null>(null);
const mapFailed = ref(false);
const { mapInstance, initMap, switchBaseLayer } = useMapInstance();

const styleLoading = ref(false);
let stopStyleLoading: (() => void) | undefined;

function onSwitchBaseLayer(name: string) {
  const map = mapInstance.value;
  if (!map) return;
  stopStyleLoading?.();
  styleLoading.value = true;
  const finish = () => {
    clearTimeout(deadline);
    map.off('style.load', finish);
    styleLoading.value = false;
    stopStyleLoading = undefined;
  };
  const deadline = setTimeout(finish, 15000);
  stopStyleLoading = finish;
  map.once('style.load', finish);
  switchBaseLayer(map, name);
}

const { isMobile } = useMobileDetection();
const isSidebarOpen = ref(false);
let tour: ReturnType<typeof driver> | undefined;
function startTour() {
  const wasOpen = isSidebarOpen.value;
  isSidebarOpen.value = true;
  tour = driver({
    showProgress: true,
    nextBtnText: tr('Next'),
    prevBtnText: tr('Previous'),
    doneBtnText: tr('Done'),
    progressText: '{{current}} / {{total}}',
    disableActiveInteraction: true,
    steps: [
      { element: '.dock nav', popover: { title: tr('Map controls'), description: tr('Select Listings, Layers or Tools. Select the same tab again to return to the map.') } },
      { element: '.dock nav button:nth-child(2)', popover: { title: tr('Layers'), description: tr(businessSelector ? 'Find businesses, transport and planning data. Use the active layer chips to turn individual layers off.' : 'Explore public transport, schools, parks and planning data.') } },
      { element: '.dock nav button:nth-child(3)', popover: { title: tr('Tools'), description: tr(businessSelector ? 'Draw an area for analysis or drop pins to compare locations.' : 'Draw an area to explore nearby public amenities.') } },
    ],
    onDestroyed() {
      isSidebarOpen.value = wasOpen && !isMobile.value;
      tour = undefined;
    },
  });
  tour.drive();
}
watch(isMobile, mobile => {
  if (mobile) tour?.destroy();
  if (mobile) isSidebarOpen.value = false;
});
const enableClustering = ref(true);

const {
  instances: placeInstances,
  fetchAll,
  toggleVisible,
  groceryTagFilters,
  toggleGroceryTagFilter,
  isDrawingMode,
  drawingVertices,
  activePolygon,
  startDrawing,
  addVertex,
  finishDrawing,
  clearPolygon,
} = usePlacesManager();

const placeTypesForPanel = computed(() =>
  placeInstances.map(inst => ({
    category: inst.config.category,
    emoji: inst.config.emoji,
    labelKey: inst.config.labelKey,
    visible: inst.visible,
    loading: inst.isLoading, error: !!inst.error, retry: inst.fetchPlaces,
    count: inst.filteredPlaces.length, selectedTagFilters: inst.selectedTagFilters,
    setSport: (group: string) => { inst.selectedTagFilters = group ? [group] : [] },
    rating: inst.visible && inst.selectedByUser ? inst.averageRating : undefined,
  }))
);

const layerStore = useLayerStore();
const siteBook = ref<InstanceType<typeof SiteWorkspace>>()
const savedPins = businessSelector ? useShopSites().sites : undefined
function openOfferSite(offer:AddressOffer) {
  if (businessSelector) void siteBook.value?.open(fromOffer(offer, layerStore.adresLocations.sale, savedPins?.value ?? []))
}
watch(() => layerStore.retailListings.siteRequest, listing => {
  if (!listing) return
  layerStore.retailListings.siteRequest = undefined
  void siteBook.value?.open(fromListing(listing))
})
const metroDetail = computed(() => layerStore.metroStops.detail ?? layerStore.metro.detail);
watch(metroDetail, detail => {
  if (detail?.mobile) isSidebarOpen.value = false;
});
const pinia = getActivePinia()!;

const {
  showShopModal,
  newShopPin,
  newShopName,
  userAddedShops,
  showDeleteConfirm,
  shopToDelete,
  onMapClick,
  cancelAddShop,
  saveShop,
  confirmDelete,
  cancelDelete,
  deleteBarbershop,
} = useShopManagement(placeInstances.find(i => i.config.category === 'barbershop')!.fetchPlaces);

const {
  isAddListingMode,
  showListingModal,
  onMapClick: onListingMapClick,
  cancelAddListing,
  saveListing,
  startAddListing: startAddListingMode,
} = useRetailListingManagement(
  layerStore.refreshRetailListings,
  mapInstance,
);

const cadastreEnabled = import.meta.env.VITE_CADASTRE_ENABLED === '1';
const picking = ref(false);
const dock = ref<InstanceType<typeof MapDock>>();
watch(() => layerStore.adresLocations.picked, pick => {
  if (pick && !isDrawingMode.value && !isPinMode.value && !isAddListingMode.value) dock.value?.showListings();
});
watch(() => layerStore.commercialSearch.request, request => {
  if (!request || !businessSelector) return
  const listings = layerStore.adresLocations
  if (request.district) listings.filters.district = request.district
  if (!listings.showAdresLocations) void layerStore.toggleAdresLocations(listings.sale)
  listings.districtSearch = ''
  listings.search = ''
  listings.picked = undefined
  listings.tab = 'inventory'
  listings.browsing = true
  dock.value?.showListings()
})
const picker = ref<InstanceType<typeof BuildingPicker>>();
watch(() => layerStore.adresLocations.request, request => {
  if (!request || !cadastreEnabled) return;
  picking.value = true;
  isSidebarOpen.value = false;
});
const listingBuilding = ref(false);
const listingAddress = ref('');
const nearbyPlaces = computed(() => {
  const places = placeInstances.filter(i => i.visible).flatMap(i =>
    i.filteredPlaces.map(p => ({ lat: p.lat, lng: p.lng, label: p.name })));
  const { retailListings, adresLocations } = layerStore;
  if (retailListings.showRetailListings) {
    for (const p of retailListings.listings) places.push({ lat: p.lat, lng: p.lng, label: p.title });
  }
  if (adresLocations.showAdresLocations) {
    for (const p of adresLocations.listings) places.push({ lat: p.lat, lng: p.lng, label: p.address_text || p.property_type || 'Address.bg' });
  }
  return places;
});

function addAtBuilding(selection: Location, address = '') {
  startAddListing();
  listingBuilding.value = true;
  listingAddress.value = address;
  onListingMapClick(selection);
}

function startAddListing() {
  if (!businessSelector) return;
  layerStore.adresLocations.inspect();
  picking.value = false;
  listingBuilding.value = false;
  listingAddress.value = '';
  // Ensure only one "add" mode is active at a time
  if (isDrawingMode.value) return;
  if (isPinMode.value) togglePinMode();
  closeComparison();
  startAddListingMode();
}

const {
  pins: comparisonPins,
  isPinMode,
  isComparisonOpen,
  pinCount: comparisonPinCount,
  addPin: addComparisonPin,
  removePin: removeComparisonPin,
  clearPins: clearComparison,
  togglePinMode,
  openComparison,
  closeComparison,
} = useLocationComparison();

const initialQuery = useRoute().query;
const tools = computed(() => {
  const link = picker.value?.buildingLink;
  return {
    building: link?.building, version: link?.version, unit: link?.unit, point: link?.point,
    area: activePolygon.value ? JSON.stringify(activePolygon.value.map(([lat, lng]) => [lng, lat])) : undefined,
    pins: comparisonPins.value.length ? JSON.stringify(comparisonPins.value.map(p => [p.lng, p.lat])) : undefined,
    compare: isComparisonOpen.value ? '1' : undefined,
  };
});
const { panel, restoreMapLink } = useMapLink(layerStore, isSidebarOpen, placeInstances, toggleVisible, enableClustering, tools);

async function restoreTools(map: MapLibreMap) {
  const get = (key: string) => field(initialQuery, key);
  clearComparison();
  if (businessSelector) {
    for (const [lng, lat] of readPoints(get('pins'), 1, 5)) {
      addComparisonMarker(addComparisonPin(lat, lng), map);
    }
    if (get('compare') === '1') openComparison();
  }
  const area = readPoints(get('area'));
  if (area.length) activePolygon.value = area.map(([lng, lat]) => [lat, lng]);
  const point = readPoints(get('point'), 1, 1)[0];
  const building_id = get('building');
  if (canPickBuilding.value && point && building_id && !/^\.{1,2}$/.test(building_id) && get('version')) {
    picking.value = true;
    await nextTick();
    await picker.value?.openBuilding({ building_id, lat: point[1], lng: point[0] }, get('version'), get('unit'));
  }
}

// Polygon drawing (watchers + keyboard handler registered automatically)
const { initDrawingLayers } = usePolygonDrawing(
  mapInstance,
  drawingVertices,
  activePolygon,
  isDrawingMode,
  clearPolygon,
);

// Map markers (comparison pin watcher registered automatically)
const { openShopPopup, addComparisonMarker, syncMarkers } = useMapMarkers(
  mapInstance,
  {
    userAddedShops,
    newShopPin,
    comparisonPins,
    removeComparisonPin,
    confirmDelete,
  },
);

const areaStats = computed(() =>
  placeInstances
    .filter(inst => inst.visible)
    .map(inst => {
      const places = inst.filteredPlaces;
      const rated = places.filter((p: any) => p.rating);
      const avgRating = rated.length
        ? rated.reduce((s: number, p: any) => s + p.rating, 0) / rated.length
        : 0;
      return {
        category: inst.config.category,
        emoji: inst.config.emoji,
        label: inst.config.category.charAt(0).toUpperCase() + inst.config.category.slice(1) + 's',
        count: places.length,
        avgRating, ratedCount: rated.length, loading: inst.isLoading, error: !!inst.error,
        topPlaces: [...places].sort((a: any, b: any) => (b.rating ?? 0) - (a.rating ?? 0)).slice(0, 4),
      };
    })
);

function beginPins() {
  if (!businessSelector) return;
  if (isAddListingMode.value) cancelAddListing();
  togglePinMode();
}

function beginDrawing() {
  if (isPinMode.value) togglePinMode();
  if (isAddListingMode.value) cancelAddListing();
  closeComparison();
  startDrawing();
}

function compare() {
  if (!businessSelector) return;
  if (isPinMode.value) togglePinMode();
  openComparison();
}

watch([isDrawingMode, isPinMode, isAddListingMode, isComparisonOpen], (current, previous) => {
  if (current.some((active, index) => active && !previous[index])) {
    isSidebarOpen.value = false;
  }
});

// ── Map init ─────────────────────────────────────────────────────────────

// Register composables during setup so Vue owns their watchers and cleanup.
// Publish the map only after its style and the deck.gl control are ready.
const readyMap = shallowRef<MapLibreMap | null>(null);
const mapSettled = inject(mapSettledKey, null);
const hasScreenLoader = !!mapSettled;
if (mapSettled) {
  watch([readyMap, mapFailed], ([map, failed]) => {
    mapSettled.value = !!map || failed;
  });
}
const canPickBuilding = computed(() => cadastreEnabled && readyMap.value && !isDrawingMode.value &&
  !isPinMode.value && !isAddListingMode.value && !activePolygon.value && !isComparisonOpen.value);
for (const inst of placeInstances) {
  usePlacesDeckLayer(inst, readyMap, enableClustering, openShopPopup);
}

let disposed = false;
onBeforeUnmount(() => {
  tour?.destroy();
  stopStyleLoading?.();
  disposed = true;
  if (mapSettled) mapSettled.value = false;
  readyMap.value = null;
  // This store owns the current map's layer state, popups and watchers.
  layerStore.setMap(null);
  layerStore.$dispose();
  delete pinia.state.value[layerStore.$id];
});

async function loadMap() {
  if (!mapContainer.value) return;
  mapFailed.value = false;
  let map: MapLibreMap;
  try {
    map = await initMap(mapContainer.value);
  } catch (error) {
    if (!disposed) {
      mapFailed.value = true;
      console.error('[MapLibre] Initialization failed:', error);
    }
    return;
  }
  if (disposed) return;
  setupHits(map, () => isDrawingMode.value || isPinMode.value || isAddListingMode.value ||
    picking.value || layerStore.adresLocations.pickingDistrict)
  layerStore.setMap(map);

  initDrawingLayers(map);
  initDeckOverlay(map);

  readyMap.value = map;
  void restoreMapLink(map, restoreTools(map));

  // Map click handler
  map.on('click', (e) => {
    if (isDrawingMode.value) {
      addVertex(e.lngLat.lat, e.lngLat.lng);
    } else if (isPinMode.value) {
      if (comparisonPins.value.length < 5) {
        const pin = addComparisonPin(e.lngLat.lat, e.lngLat.lng);
        addComparisonMarker(pin, map);
      }
      if (comparisonPins.value.length >= 5) togglePinMode();
    } else if (isAddListingMode.value) {
      onListingMapClick(e.lngLat);
    } else if (picker.value && !isSidebarOpen.value) {
      picker.value.click(e);
    } else if (businessSelector) {
      onMapClick(e.lngLat);
    }
  });

  // Render loop: sync low-count DOM markers (user-added shops, new shop pin)
  map.on('render', () => syncMarkers(map));
}

function retryComparisonPlaces() {
  for (const layer of placeInstances) {
    if (layer.error && !layer.isLoading) void layer.fetchPlaces();
  }
}

onMounted(() => {
  if (businessSelector) void fetchAll();
  void loadMap();
});
</script>

<style scoped>
.map-container {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  height: 100vh;
  width: 100%;
}

.content-wrapper {
  display: flex;
  flex: 1;
  overflow: hidden;
  position: relative;
}

.app-header .geocoding-search {
  position: relative;
  inset: auto;
  width: min(38vw, 480px);
}
.app-header :deep(.search-input-wrapper) {
  background: #1c1e23;
  box-shadow: none;
  border-color: #ffffff1a;
}
.choose-building, .mode-bar button {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 14px;
  background: #ffffff0d;
  border-radius: 9px;
  color: #ffbc98;
  border: none;
  font-size: 14px;
  cursor: pointer;
}
.choose-building { margin: 12px 16px; }
.mode-bar {
  position: absolute;
  bottom: 36px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 6px 6px 14px;
  color: #f5f0e8;
  background: #111318;
  border-radius: 12px;
  z-index: 1000;
  white-space: nowrap;
  font-size: 14px;
}
.map-wrapper .map-stats { left: 16px; top: auto; bottom: 40px; transform: none; }
.map-wrapper .area-panel, .map-wrapper .comparison-panel { right: 56px; }
@media (max-width: 767px), (pointer: coarse) {
  .map-container { height: 100dvh; }
  .app-header .geocoding-search { flex: 1; width: auto; max-width: none; min-width: 0; pointer-events: auto; }
  .map-wrapper .mode-bar { max-width: calc(100% - 16px); white-space: normal; }
  .map-wrapper .map-stats { top: 64px; bottom: auto; left: 10px; }
  .map-wrapper :deep(.maplibregl-ctrl-top-right) { top: 52px; }
  .map-wrapper :deep(.maplibregl-ctrl-bottom-right) { bottom: 74px; }
  .map-wrapper :deep(.maplibregl-ctrl-group button) { width: 44px; height: 44px; }
  .map-wrapper .area-panel, .map-wrapper .comparison-panel, .map-wrapper .picker,
  .map-wrapper .mode-bar, .map-wrapper .polygon-controls {
    top: auto;
    bottom: calc(66px + max(8px, env(safe-area-inset-bottom)));
    max-height: min(54dvh, 100% - 146px);
  }
  .map-wrapper .area-panel, .map-wrapper .comparison-panel {
    right: 8px;
    width: min(100% - 16px, 400px);
    border-radius: 14px;
  }
}
.map-wrapper {
  flex: 1;
  position: relative;
}

.map-style-loading {
  position: absolute;
  z-index: 11;
  top: 12px;
  left: 50%;
  translate: -50%;
  max-width: calc(100% - 104px);
  padding: 8px 12px;
  border-radius: 8px;
  background: var(--color-bg);
  color: var(--color-text);
  font-size: 13px;
  pointer-events: none;
}

.map-wrapper.drawing-cursor :deep(.maplibregl-canvas) {
  cursor: crosshair !important;
}

.drawing-overlay {
  position: absolute;
  inset: 0;
  z-index: 999;
  box-shadow: inset 0 0 0 3px #d97757;
  pointer-events: none;
}

.map-wrapper.pin-cursor :deep(.maplibregl-canvas) {
  cursor: cell !important;
}

.map-wrapper.listing-cursor :deep(.maplibregl-canvas) {
  cursor: crosshair !important;
}


.map-div {
  position: absolute;
  inset: 0;
}

/* User-added & new shop marker styles (kept as DOM markers) */
:deep(.shop-marker-wrapper.saved-shop-marker) { --pin-color: #d97757; }
:deep(.shop-marker-wrapper.new-shop-marker) { --pin-color: #6366f1; }

:deep(.shop-pin-marker) {
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.2s;
}

:deep(.shop-pin-marker:hover) {
  transform: scale(1.18);
}

:deep(.shop-pin-head) {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: rgba(250, 248, 244, 0.72);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid var(--pin-color, #d97757);
  box-shadow: 0 0 0 1px rgba(0,0,0,0.12), 0 2px 8px rgba(0,0,0,0.25);
  position: relative;
}

:deep(.map-dark .shop-pin-head) {
  background: rgba(15, 15, 20, 0.65);
  box-shadow: 0 0 0 1px rgba(0,0,0,0.3), 0 2px 8px rgba(0,0,0,0.5);
}

:deep(.shop-pin-head .material-symbols-outlined) {
  font-size: 15px;
  line-height: 1;
  color: var(--pin-color, #d97757);
}

/* Comparison pin markers */
:deep(.comparison-pin-dot) {
  width: 26px;
  height: 26px;
  border-radius: 50% 50% 50% 0;
  transform: rotate(-45deg);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.7rem;
  font-weight: 700;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
  border: 2px solid rgba(255, 255, 255, 0.3);
}

:deep(.comparison-pin-dot.dot-1) {
  background: #d97757;
  color: #fff;
}
:deep(.comparison-pin-dot.dot-2) {
  background: #10b981;
  color: #fff;
}
:deep(.comparison-pin-dot.dot-3) {
  background: #f59e0b;
  color: #fff;
}
:deep(.comparison-pin-dot.dot-4) {
  background: #c05e3a;
  color: #fff;
}
:deep(.comparison-pin-dot.dot-5) {
  background: #c4b8ae;
  color: #161B16;
}

:deep(.comparison-pin-dot > span) {
  transform: rotate(45deg);
}

:deep(.geocoding-marker) {
  cursor: pointer;
  transform: translate(-50%, -100%);
}

:deep(.geocoding-marker-dot) {
  width: 32px;
  height: 32px;
  border-radius: 50% 50% 50% 0;
  transform: rotate(-45deg);
  background: #6366f1;
  border: 2px solid rgba(255, 255, 255, 0.4);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
