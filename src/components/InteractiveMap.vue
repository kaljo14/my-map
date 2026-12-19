<template>
  <div class="map-container">
    <AppHeader v-if="!isMobile" @help="startTour" />

    <div class="content-wrapper">
      <div v-if="isMobile && isSidebarOpen" class="drawer-backdrop" @click="isSidebarOpen = false"></div>
      <div class="sidebar-wrapper" @transitionend.self="tour?.refresh()" :class="{ closed: !isSidebarOpen }" @keydown.esc="isSidebarOpen = false">
        <AnalysisPanel
          :inert="!isSidebarOpen"
          @logout="logout"
          :isMobile="isMobile"
          :placeTypes="placeTypesForPanel"
          :enableClustering="enableClustering"
          :groceryTagFilters="groceryTagFilters"
          :isDrawingMode="isDrawingMode"
          :hasActivePolygon="!!activePolygon"
          :pins="comparisonPins"
          :pinCount="comparisonPinCount"
          :isPinMode="isPinMode"
          :isComparisonOpen="isComparisonOpen"
          @togglePlaceType="toggleVisible"
          @toggleClustering="enableClustering = !enableClustering"
          @toggleGroceryTagFilter="toggleGroceryTagFilter"
          @startDrawing="startDrawing"
          @clearPolygon="clearPolygon"
          @togglePinMode="togglePinMode"
          @clearComparison="clearComparison"
          @removePin="removeComparisonPin"
          @compareLocations="openComparison"
          @closeComparison="closeComparison"
          @switchBaseLayer="onSwitchBaseLayer"
          @startAddListing="startAddListing"
        >
          <button v-if="canPickBuilding && !picking" class="choose-building" @click="picking = true; isSidebarOpen = false">
            <span class="material-symbols-outlined">domain</span> Choose a building
          </button>
        </AnalysisPanel>

        <button
          class="sidebar-toggle"
          :aria-expanded="isSidebarOpen"
          @click="isSidebarOpen = !isSidebarOpen"
          :aria-label="isSidebarOpen ? 'Close sidebar' : 'Open sidebar'"
          title="Toggle Sidebar"
        >
          <svg v-if="isMobile" width="24" height="24" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
            <path v-if="isSidebarOpen" d="M6 6l12 12M18 6L6 18" />
            <path v-else d="M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5" />
          </svg>
          <template v-else>
            <span class="material-symbols-outlined" aria-hidden="true">{{ isSidebarOpen ? 'chevron_left' : 'tune' }}</span>
            <span v-if="!isSidebarOpen">{{ $t('analysis.settings.filterButton') }}</span>
          </template>
        </button>
      </div>

      <!-- Map -->
      <div :inert="isMobile && isSidebarOpen" class="map-wrapper" :class="{ 'drawing-cursor': isDrawingMode, 'pin-cursor': isPinMode, 'listing-cursor': isAddListingMode }">
        <GeocodingSearch :map-instance="mapInstance" />

        <BuildingPicker v-if="picking && readyMap && canPickBuilding" ref="picker" :map="readyMap" :places="nearbyPlaces"
          @close="picking = false; layerStore.adresLocations.inspect()" @retail="addAtBuilding" />

        <PolygonControls
          v-if="!isMobile || isDrawingMode"
          :isDrawingMode="isDrawingMode"
          :hasActivePolygon="!!activePolygon"
          :vertexCount="drawingVertices.length"
          :filteredCount="totalFilteredCount"
          @finish="finishDrawing"
          @clear="clearPolygon"
        />

        <!-- Drawing mode overlay -->
        <div v-if="isDrawingMode" class="drawing-overlay"></div>

        <!-- MapLibre container -->
        <div ref="mapContainer" class="map-div" :class="{ 'map-dark': isDarkMap }"></div>

        <!-- Area Analysis Panel — floats over map when polygon is active -->
        <AreaAnalysisPanel
          v-if="activePolygon && !isDrawingMode"
          :stats="areaStats"
          :class="{ 'shifted-left': isComparisonOpen }"
          @clear="clearPolygon"
        />

        <!-- Location Comparison Panel — floats over map -->
        <LocationComparisonPanel
          v-if="isComparisonOpen"
          :pins="comparisonPins"
          @close="closeComparison"
          @export="() => {}"
        />
      </div>
    </div>

    <!-- Add Shop Modal -->
    <ShopModal
      :show="showShopModal"
      v-model="newShopName"
      @cancel="cancelAddShop"
      @save="saveShop"
    />

    <!-- Add Retail Listing Modal -->
    <RetailListingModal
      :show="showListingModal"
      :from-building="listingBuilding"
      :initial-address="listingAddress"
      @close="cancelAddListing"
      @save="saveListing"
    />

    <!-- Delete Confirmation Modal -->
    <DeleteConfirmModal
      :show="showDeleteConfirm"
      :shopName="shopToDelete?.name"
      @confirm="deleteBarbershop"
      @cancel="cancelDelete"
    />

  </div>
</template>

<script setup lang="ts">
import { driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import { watch, ref, shallowRef, computed, onMounted, onBeforeUnmount } from 'vue';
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
import AnalysisPanel from './map/AnalysisPanel.vue';
import ShopModal from './map/ShopModal.vue';
import RetailListingModal from './map/RetailListingModal.vue';
import DeleteConfirmModal from './map/DeleteConfirmModal.vue';
import AppHeader from './map/AppHeader.vue';
import LocationComparisonPanel from './map/LocationComparisonPanel.vue';
import AreaAnalysisPanel from './map/AreaAnalysisPanel.vue';
import PolygonControls from './map/PolygonControls.vue';
import GeocodingSearch from './map/GeocodingSearch.vue';
import { isDarkMap } from '@/stores/mapConfig';

const { logout } = auth;

const mapContainer = ref<HTMLElement | null>(null);
const { mapInstance, initMap, switchBaseLayer } = useMapInstance();

function onSwitchBaseLayer(name: string) {
  if (mapInstance.value) switchBaseLayer(mapInstance.value, name);
}

const { isMobile } = useMobileDetection();
const isSidebarOpen = ref(window.matchMedia('(min-width: 1024px) and (pointer: fine)').matches);
let tour: ReturnType<typeof driver> | undefined;
function startTour() {
  const wasOpen = isSidebarOpen.value;
  isSidebarOpen.value = true;
  tour = driver({
    showProgress: true,
    disableActiveInteraction: true,
    steps: [
      { element: '.sidebar-toggle', popover: { title: 'Map filters', description: 'Open or close the sidebar here to give the map more room.' } },
      { element: '.analysis-panel', popover: { title: 'Listings and places', description: 'Choose which listings and businesses to show. Expand More layers for population, transport and area analysis.' } },
      { element: '.map-div', popover: { title: 'Explore the map', description: 'Zoom in and select a marker for details. Use the drawing tools in the sidebar to study a smaller area.' } },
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
    rating: inst.visible && inst.selectedByUser ? inst.averageRating : undefined,
  }))
);

const layerStore = useLayerStore();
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
  editBarbershop,
  confirmDelete,
  cancelDelete,
  deleteBarbershop,
} = useShopManagement(placeInstances[0]!.fetchPlaces);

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
  layerStore.adresLocations.inspect();
  picking.value = false;
  listingBuilding.value = false;
  listingAddress.value = '';
  // Ensure only one "add" mode is active at a time
  if (isDrawingMode.value) return;
  if (isPinMode.value) togglePinMode();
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
    togglePinMode,
    editBarbershop,
    confirmDelete,
  },
);

const totalFilteredCount = computed(() =>
  placeInstances.reduce((sum, inst) => sum + (inst.visible ? inst.filteredPlaces.length : 0), 0)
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
        avgRating,
        topPlaces: [...places].sort((a: any, b: any) => (b.rating ?? 0) - (a.rating ?? 0)).slice(0, 4),
      };
    })
);

watch([isDrawingMode, isPinMode, isAddListingMode, isComparisonOpen], (current, previous) => {
  if (isMobile.value && current.some((active, index) => active && !previous[index])) {
    isSidebarOpen.value = false;
  }
});

// ── Map init ─────────────────────────────────────────────────────────────

// Register composables during setup so Vue owns their watchers and cleanup.
// Publish the map only after its style and the deck.gl control are ready.
const readyMap = shallowRef<MapLibreMap | null>(null);
const canPickBuilding = computed(() => cadastreEnabled && readyMap.value && !isDrawingMode.value &&
  !isPinMode.value && !isAddListingMode.value && !activePolygon.value && !isComparisonOpen.value);
for (const inst of placeInstances) {
  usePlacesDeckLayer(inst, readyMap, enableClustering, openShopPopup);
}

let disposed = false;
onBeforeUnmount(() => {
  tour?.destroy();
  disposed = true;
  readyMap.value = null;
  // This store owns the current map's layer state, popups and watchers.
  layerStore.setMap(null);
  layerStore.$dispose();
  delete pinia.state.value[layerStore.$id];
});

onMounted(async () => {
  fetchAll();

  if (!mapContainer.value) return;
  let map: MapLibreMap;
  try {
    map = await initMap(mapContainer.value);
  } catch (error) {
    if (!disposed) console.error('[MapLibre] Initialization failed:', error);
    return;
  }
  if (disposed) return;
  layerStore.setMap(map);

  initDrawingLayers(map);
  initDeckOverlay(map);

  readyMap.value = map;
  void layerStore.toggleRetailListings();
  void layerStore.toggleAdresLocations();

  // Map click handler
  map.on('click', (e) => {
    if (isDrawingMode.value) {
      addVertex(e.lngLat.lat, e.lngLat.lng);
    } else if (isPinMode.value) {
      if (comparisonPins.value.length < 5) {
        const pin = addComparisonPin(e.lngLat.lat, e.lngLat.lng);
        addComparisonMarker(pin, map, comparisonPins.value.length);
      }
      if (comparisonPins.value.length >= 5) togglePinMode();
    } else if (isAddListingMode.value) {
      onListingMapClick(e.lngLat);
    } else if (picker.value) {
      picker.value.click(e);
    } else {
      onMapClick(e.lngLat);
    }
  });

  // Render loop: sync low-count DOM markers (user-added shops, new shop pin)
  map.on('render', () => syncMarkers(map));
});
</script>

<style scoped>
.map-container {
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

.sidebar-wrapper {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  width: 380px;
  z-index: 2000;
  transition: transform 0.3s ease-in-out;
  box-shadow: 4px 0 20px rgba(0, 0, 0, 0.4);
}

.sidebar-wrapper.closed {
  transform: translateX(-100%);
}

@media (min-width: 768px) and (pointer: fine) {
  .sidebar-wrapper { position: relative; width: 332px; flex-shrink: 0; box-shadow: none; }
  .sidebar-wrapper.closed { position: absolute; }
  .sidebar-wrapper:not(.closed) .sidebar-toggle {
    right: -32px;
    width: 32px;
    border-radius: 0 10px 10px 0;
  }
}
.sidebar-toggle {
  position: absolute;
  top: 10px;
  right: -112px;
  width: 100px;
  height: 40px;
  background: #101216;
  color: #fff;
  display: flex;
  gap: 6px;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  border: none;
  cursor: pointer;
  box-shadow: 0 3px 12px #0003;
}
.sidebar-toggle:hover { background: #292b30; }
.choose-building {
  margin: 8px 16px 16px;
  display: flex;
  gap: 8px;
  align-items: center;
  background: var(--color-bg);
  color: var(--color-text);
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
}
.choose-building:hover { border-color: var(--color-accent); }
.choose-building span { color: var(--color-accent); font-size: 18px; }
@media (max-width: 767px), (pointer: coarse) {
  .map-container { height: 100dvh; }
  .drawer-backdrop {
    position: absolute;
    inset: 0;
    background: rgb(0 0 0 / 40%);
    z-index: 1900;
  }
  .sidebar-wrapper { width: min(380px, 100% - 64px); }
  .sidebar-wrapper.closed { box-shadow: none; }
  .sidebar-toggle, .sidebar-toggle:hover {
    top: 10px;
    right: -54px;
    transform: none;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 1px solid rgb(255 255 255 / 15%);
    border-radius: 12px;
    color: #f5f0e8;
    box-shadow: 0 3px 12px rgb(0 0 0 / 22%);
  }
  .map-wrapper :deep(.maplibregl-ctrl-top-right) { top: 64px; }
  .map-wrapper :deep(.maplibregl-ctrl-group button) {
    width: 44px;
    height: 44px;
  }
  .map-wrapper .area-panel, .map-wrapper .comparison-panel {
    top: auto;
    bottom: 0;
    right: 0;
    width: min(100%, 400px);
    max-height: min(54dvh, 100% - 64px);
    border-radius: 16px 16px 0 0;
    padding-bottom: env(safe-area-inset-bottom);
  }
}

.map-wrapper {
  flex: 1;
  position: relative;
}

.map-wrapper.drawing-cursor :deep(.maplibregl-canvas) {
  cursor: crosshair !important;
}

.drawing-overlay {
  position: absolute;
  inset: 0;
  z-index: 999;
  background: rgba(245, 158, 11, 0.3);
  pointer-events: none;
}

.map-wrapper.pin-cursor :deep(.maplibregl-canvas) {
  cursor: cell !important;
}

.map-wrapper.listing-cursor :deep(.maplibregl-canvas) {
  cursor: crosshair !important;
}

/* Shift area panel left when comparison panel is also open */
:deep(.shifted-left) {
  right: 348px !important;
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
