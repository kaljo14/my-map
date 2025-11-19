<template>
  <div class="map-container">
    <!-- Analysis Panel -->
    <div class="analysis-panel">
      <h2 class="panel-title">Barbershop Analysis - Sofia</h2>
      
      <!-- Statistics -->
      <div class="stats-section">
        <h3>Statistics</h3>
        <div class="stat-card">
          <div class="stat-value">{{ filteredBarbershops.length }}</div>
          <div class="stat-label">Total Barbershops</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">{{ averageRating.toFixed(1) }}</div>
          <div class="stat-label">Avg Rating</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">€{{ averagePrice.toFixed(0) }}</div>
          <div class="stat-label">Avg Price</div>
        </div>
      </div>

      <!-- Filters -->
      <div class="filters-section">
        <h3>Filters</h3>
        
        <div class="filter-group">
          <label>Rating (min):</label>
          <input 
            type="range" 
            min="0" 
            max="5" 
            step="0.5" 
            v-model.number="filters.minRating"
            class="slider"
          />
          <span class="filter-value">{{ filters.minRating }}</span>
        </div>

        <div class="filter-group">
          <label>Price Range:</label>
          <div class="price-range">
            <input 
              type="number" 
              v-model.number="filters.minPrice" 
              placeholder="Min"
              class="price-input"
            />
            <span>-</span>
            <input 
              type="number" 
              v-model.number="filters.maxPrice" 
              placeholder="Max"
              class="price-input"
            />
          </div>
        </div>

        <div class="filter-group">
          <label>Services:</label>
          <div class="checkbox-group">
            <label v-for="service in availableServices" :key="service">
              <input 
                type="checkbox" 
                :value="service" 
                v-model="filters.services"
              />
              {{ service }}
            </label>
          </div>
        </div>

        <button @click="resetFilters" class="reset-btn">Reset Filters</button>
      </div>

      <!-- Opportunity Zones -->
      <div class="opportunity-section">
        <h3>Opportunity Zones</h3>
        <p class="opportunity-description">
          Find locations with no barbershops within {{ searchRadius }}km radius
        </p>
        <div class="filter-group">
          <label>Search Radius (km):</label>
          <input 
            type="range" 
            min="1" 
            max="5" 
            step="0.5" 
            v-model.number="searchRadius"
            class="slider"
          />
          <span class="filter-value">{{ searchRadius }}km</span>
        </div>
        <button 
          @click="toggleOpportunityZones" 
          :class="['opportunity-btn', { active: showOpportunityZones }]"
        >
          {{ showOpportunityZones ? 'Hide' : 'Show' }} Opportunity Zones
        </button>
        <div v-if="showOpportunityZones" class="opportunity-count">
          {{ opportunityZones.length }} potential locations found
        </div>
      </div>

      <!-- Add Barbershop Section -->
      <div class="opportunity-section">
        <h3>Add Barbershop</h3>
        <p class="opportunity-description">
          Click the button below to enable adding a new barbershop location by clicking on the map.
        </p>
        <button 
          @click="toggleAddShopMode" 
          :class="['opportunity-btn', { active: isAddShopMode }]"
        >
          {{ isAddShopMode ? 'Cancel Adding Barbershop' : 'Add Barbershop' }}
        </button>
      </div>



      <!-- Price Distribution -->
      <div class="distribution-section">
        <h3>Price Distribution</h3>
        <div class="price-bars">
          <div 
            v-for="(count, range) in priceDistribution" 
            :key="range"
            class="price-bar"
          >
            <div class="bar-label">{{ range }}</div>
            <div class="bar-container">
              <div 
                class="bar-fill" 
                :style="{ width: `${(count / maxPriceCount) * 100}%` }"
              ></div>
              <span class="bar-count">{{ count }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Map -->
    <div class="map-wrapper">


    <l-map
      :zoom="zoom"
      :center="center"
      :use-global-leaflet="true"
      :max-zoom="18"
      @click="onMapClick"
      @ready="onMapReady"
    >
      <l-control-layers />
      <l-tile-layer
        v-for="layer in baseLayers"
        :key="layer.name"
        :name="layer.name"
        :url="layer.url"
        :visible="layer.visible"
        layer-type="base"
        :attribution="layer.attribution"
      ></l-tile-layer>

      <!-- Temporary Pin for New Shop -->
      <l-marker
        v-if="newShopPin"
        :lat-lng="[newShopPin.lat, newShopPin.lng]"
      >
        <l-icon :icon-anchor="[20, 40]" class-name="new-shop-marker">
          <div class="shop-marker-content new">
            📍
          </div>
        </l-icon>
      </l-marker>

      <!-- Drawn Lines -->

      
      
      <l-geo-json
        v-for="(feature, index) in savedFeatures"
        :key="`feature-${index}`"
        :geojson="feature"
        :options="{ style: () => ({ color: feature.properties.color || '#3b82f6', weight: 4 }) }"
      >
        <l-popup>
          <div>
            <strong>{{ feature.properties.name }}</strong><br>
            Added: {{ new Date(feature.properties.timestamp).toLocaleDateString() }}
          </div>
        </l-popup>
      </l-geo-json>
    </l-map>

    <!-- Add Shop Modal -->
    <div v-if="showShopModal" class="shop-modal-overlay">
      <div class="shop-modal">
        <h3>Add Barbershop Location</h3>
        <div class="form-group">
          <label>Barbershop Name:</label>
          <input 
            v-model="newShopName" 
            type="text" 
            placeholder="e.g. Cool Cuts"
            class="modal-input"
            ref="shopInput"
            @keyup.enter="saveShop"
          />
        </div>
        <div class="modal-actions">
          <button @click="cancelAddShop" class="cancel-btn">Cancel</button>
          <button @click="saveShop" class="save-btn">Save Barbershop</button>
        </div>
      </div>
    </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from "vue";
import {
  LMap,
  LTileLayer,
  LMarker,
  LIcon,
  LPopup,
  LControlLayers,
  LPolyline,
  LGeoJson,
} from "@vue-leaflet/vue-leaflet";
import L from "leaflet";
import "leaflet.markercluster";
import "leaflet-draw";
import "leaflet-draw/dist/leaflet.draw.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";

import { baseLayers } from "@/stores/mapConfig";

const zoom = ref(12);
const center = ref<[number, number]>([42.6977, 23.3219]); // Sofia center
const leafletMap = ref<L.Map | null>(null);

// Cluster groups
const barbershopClusterGroup = ref<L.MarkerClusterGroup | null>(null);
const opportunityClusterGroup = ref<L.MarkerClusterGroup | null>(null);
const userShopClusterGroup = ref<L.MarkerClusterGroup | null>(null);

const onMapReady = (map: L.Map) => {
  leafletMap.value = map;
  
  // Initialize cluster groups
  barbershopClusterGroup.value = L.markerClusterGroup({ spiderfyOnMaxZoom: true });
  opportunityClusterGroup.value = L.markerClusterGroup({ spiderfyOnMaxZoom: true });
  userShopClusterGroup.value = L.markerClusterGroup({ spiderfyOnMaxZoom: true });
  
  map.addLayer(barbershopClusterGroup.value);
  map.addLayer(userShopClusterGroup.value);
  
  // Initialize Draw Control
  const drawControl = new L.Control.Draw({
    draw: {
      polyline: {
        shapeOptions: {
          color: '#3b82f6',
          weight: 4
        }
      },
      polygon: {
        allowIntersection: false,
        drawError: {
          color: '#e1e100',
          message: '<strong>Oh snap!<strong> you can\'t draw that!'
        },
        shapeOptions: {
          color: '#3b82f6'
        }
      },
      rectangle: false,
      circle: false,
      marker: false,
      circlemarker: false
    },
    edit: {
      featureGroup: new L.FeatureGroup(), // Required for edit toolbar, even if empty
      remove: false,
      edit: false
    }
  });
  
  map.addControl(drawControl);

  map.on(L.Draw.Event.CREATED, (e: any) => {
    const layer = e.layer;
    saveShapeFromDraw(layer);
  });
  
  // Initial marker population
  updateMarkers(map);
};

interface Barbershop {
  id: string | number;
  name: string;
  lat: number;
  lng: number;
  price: number;
  rating: number;
  reviews: number;
  services: string[];
  address?: string;
  business_status?: string;
}

const barbershops = ref<Barbershop[]>([]);
const isLoading = ref(true);
const error = ref<string | null>(null);

// Fetch barbershops from API
const fetchBarbershops = async () => {
  try {
    isLoading.value = true;
    error.value = null;
    const response = await fetch('http://localhost:8080/api/barbershops');
    
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    
    const data = await response.json();
    barbershops.value = data.map((shop: any) => ({
      id: shop.place_id, // Map place_id to id
      name: shop.name,
      lat: shop.lat,
      lng: shop.lng,
      address: shop.address,
      business_status: shop.business_status,
      rating: shop.rating || 0,
      // Default values for fields missing in API
      price: 0, // Assuming price is not directly from API for now, or will be added later
      reviews: 0, // Assuming reviews is not directly from API for now, or will be added later
      services: [] // Assuming services is not directly from API for now, or will be added later
    }));
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Failed to fetch barbershops';
    console.error('Error fetching barbershops:', err);
  } finally {
    isLoading.value = false;
  }
};

onMounted(() => {
  fetchBarbershops();
});

const filters = ref({
  minRating: 0,
  minPrice: null as number | null,
  maxPrice: null as number | null,
  services: [] as string[],
});

const availableServices = computed(() => {
  const allServices = new Set<string>();
  barbershops.value.forEach(shop => {
    shop.services.forEach(service => allServices.add(service));
  });
  return Array.from(allServices).sort();
});

const filteredBarbershops = computed(() => {
  return barbershops.value.filter(shop => {
    if (shop.rating < filters.value.minRating) return false;
    if (filters.value.minPrice !== null && shop.price < filters.value.minPrice) return false;
    if (filters.value.maxPrice !== null && shop.price > filters.value.maxPrice) return false;
    if (filters.value.services.length > 0) {
      const hasService = filters.value.services.some(service => 
        shop.services.includes(service)
      );
      if (!hasService) return false;
    }
    return true;
  });
});

const averageRating = computed(() => {
  if (filteredBarbershops.value.length === 0) return 0;
  const sum = filteredBarbershops.value.reduce((acc, shop) => acc + shop.rating, 0);
  return sum / filteredBarbershops.value.length;
});

const averagePrice = computed(() => {
  if (filteredBarbershops.value.length === 0) return 0;
  const sum = filteredBarbershops.value.reduce((acc, shop) => acc + shop.price, 0);
  return sum / filteredBarbershops.value.length;
});

const priceDistribution = computed(() => {
  const ranges = {
    "€0-15": 0,
    "€16-20": 0,
    "€21-25": 0,
    "€26-30": 0,
    "€31-35": 0,
    "€36+": 0,
  };
  
  filteredBarbershops.value.forEach(shop => {
    if (shop.price <= 15) ranges["€0-15"]++;
    else if (shop.price <= 20) ranges["€16-20"]++;
    else if (shop.price <= 25) ranges["€21-25"]++;
    else if (shop.price <= 30) ranges["€26-30"]++;
    else if (shop.price <= 35) ranges["€31-35"]++;
    else ranges["€36+"]++;
  });
  
  return ranges;
});

const maxPriceCount = computed(() => {
  return Math.max(...Object.values(priceDistribution.value), 1);
});

const getRatingClass = (rating: number) => {
  if (rating >= 4.5) return "rating-excellent";
  if (rating >= 4.0) return "rating-good";
  if (rating >= 3.5) return "rating-average";
  return "rating-poor";
};

const getStars = (rating: number) => {
  const fullStars = Math.floor(rating);
  const hasHalfStar = rating % 1 >= 0.5;
  return "★".repeat(fullStars) + (hasHalfStar ? "½" : "") + "☆".repeat(5 - fullStars - (hasHalfStar ? 1 : 0));
};

const resetFilters = () => {
  filters.value = {
    minRating: 0,
    minPrice: null,
    maxPrice: null,
    services: [],
  };
};

// --- Opportunity Zones Logic ---
// Calculate areas with low density of barbershops
const searchRadius = ref(1.5); // km
const showOpportunityZones = ref(false);

interface OpportunityZone {
  lat: number;
  lng: number;
  nearestDistance: number;
}

const calculateDistance = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
  const R = 6371; // Earth's radius in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

// Generate opportunity zones using a grid approach
const opportunityZones = computed((): OpportunityZone[] => {
  if (!showOpportunityZones.value) return [];
  
  const zones: OpportunityZone[] = [];
  
  // Define Sofia bounds
  const latStart = 42.62;
  const latEnd = 42.75;
  const minLng = 23.27;
  const maxLng = 23.38;
  
  // Grid step size (smaller = more points, more accurate but slower)
  // Using 0.015 (~1.5km) for better performance while maintaining accuracy
  const gridStep = 0.015;
  
  // Check each grid point
  for (let lat = latStart; lat <= latEnd; lat += gridStep) {
    for (let lng = minLng; lng <= maxLng; lng += gridStep) {
      // Find distance to nearest barbershop
      let minDistance = Infinity;
      
      barbershops.value.forEach(shop => {
        const dist = calculateDistance(lat, lng, shop.lat, shop.lng);
        if (dist < minDistance) minDistance = dist;
      });
      
      // If nearest shop is further than radius, it's an opportunity zone
      if (minDistance > searchRadius.value) {
        zones.push({
          lat,
          lng,
          nearestDistance: minDistance
        });
      }
    }
  }
  
  // Filter to avoid too many overlapping points
  // Keep only zones that are at least 0.5km apart
  const filteredZones: OpportunityZone[] = [];
  const minZoneDistance = 0.5; // km
  
  zones.forEach(zone => {
    const isTooClose = filteredZones.some(existing => 
      calculateDistance(zone.lat, zone.lng, existing.lat, existing.lng) < minZoneDistance
    );
    
    if (!isTooClose) {
      filteredZones.push(zone);
    }
  });
  
  // Sort by distance (furthest from nearest barbershop = best opportunity)
  return filteredZones.sort((a, b) => b.nearestDistance - a.nearestDistance);
});

const toggleOpportunityZones = () => {
  showOpportunityZones.value = !showOpportunityZones.value;
};

// --- Barbershop / Pin Functionality ---

interface ShopLocation {
  lat: number;
  lng: number;
  name: string;
  timestamp: number;
}

const showShopModal = ref(false);
const newShopPin = ref<{lat: number, lng: number} | null>(null);
const newShopName = ref("");
const userAddedShops = ref<ShopLocation[]>([]);
const isAddShopMode = ref(false);

const toggleAddShopMode = () => {
  isAddShopMode.value = !isAddShopMode.value;
  if (!isAddShopMode.value) {
    newShopPin.value = null;
    showShopModal.value = false;
  }
};

const onMapClick = (e: any) => {
  if (!isAddShopMode.value) return;

  // e.latlng contains the coordinates
  newShopPin.value = {
    lat: e.latlng.lat,
    lng: e.latlng.lng
  };
  newShopName.value = "";
  showShopModal.value = true;
};

const cancelAddShop = () => {
  showShopModal.value = false;
  newShopPin.value = null;
  isAddShopMode.value = false; // Exit mode on cancel
};

const saveShop = async () => {
  if (!newShopPin.value) return;

  const shopData = {
    name: newShopName.value || "Untitled Barbershop",
    lat: newShopPin.value.lat,
    lng: newShopPin.value.lng,
    address: "", // Empty for now, as it's not collected in the modal
    business_status: "OPERATIONAL", // Default status for a new shop
    rating: 0 // Default rating for a new shop
  };

  try {
    const response = await fetch('http://localhost:8080/api/barbershops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(shopData)
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const savedShop = await response.json();
    console.log("Barbershop saved successfully:", savedShop);

    // Add to local state for immediate display
    userAddedShops.value.push({
      ...savedShop,
      timestamp: Date.now()
    });

    // Refresh the main barbershops list to include the newly added shop
    await fetchBarbershops();
  } catch (error) {
    console.error("Failed to save barbershop:", error);
    alert("Failed to save barbershop. Please try again.");
    return; // Don't close modal on error
  }

  showShopModal.value = false;
  newShopPin.value = null;
  isAddShopMode.value = false; // Exit mode after saving
};

// Update markers in cluster groups
const updateMarkers = (map: L.Map) => {
  if (!barbershopClusterGroup.value || !userShopClusterGroup.value || !opportunityClusterGroup.value) return;
  
  // Ensure map is ready before manipulating layers
  map.whenReady(() => {
    // Clear existing markers
    barbershopClusterGroup.value!.clearLayers();
    userShopClusterGroup.value!.clearLayers();
    opportunityClusterGroup.value!.clearLayers();
    
    // Add barbershop markers
    filteredBarbershops.value.forEach((shop) => {
      const marker = L.marker([shop.lat, shop.lng], {
        icon: L.divIcon({
          className: 'barbershop-marker',
          html: `<div class="shop-marker-content saved">💈</div>`,
          iconSize: [60, 60],
          iconAnchor: [30, 60]
        })
      });
      
      marker.bindPopup(`
        <div class="popup-content">
          <h3 class="popup-title">${shop.name}</h3>
          <div class="popup-info">
            <div class="info-row"><strong>Rating:</strong> ${'⭐'.repeat(Math.round(shop.rating))} (${shop.rating})</div>
            <div class="info-row"><strong>Price:</strong> ${'💰'.repeat(shop.price)}</div>
            <div class="info-row"><strong>Services:</strong> ${shop.services.join(', ')}</div>
            <div class="info-row"><strong>Reviews:</strong> ${shop.reviews}</div>
            ${shop.address ? `<div class="info-row"><strong>Address:</strong> ${shop.address}</div>` : ''}
          </div>
        </div>
      `);
      
      barbershopClusterGroup.value!.addLayer(marker);
    });
    
    // Add user-added shop markers
    userAddedShops.value.forEach((shop) => {
      const marker = L.marker([shop.lat, shop.lng], {
        icon: L.divIcon({
          className: 'saved-shop-marker',
          html: `<div class="shop-marker-content saved">💈</div>`,
          iconSize: [60, 60],
          iconAnchor: [30, 60]
        })
      });
      
      marker.bindPopup(`
        <div class="popup-content">
          <h3 class="popup-title">${shop.name}</h3>
          <div class="popup-info">
            <div class="info-row"><strong>Added:</strong> ${new Date(shop.timestamp).toLocaleDateString()}</div>
          </div>
        </div>
      `);
      
      userShopClusterGroup.value!.addLayer(marker);
    });
    
    // Add opportunity zone markers if visible
    if (showOpportunityZones.value) {
      opportunityZones.value.forEach((zone) => {
        const marker = L.marker([zone.lat, zone.lng], {
          icon: L.divIcon({
            className: 'opportunity-marker',
            html: `<div class="opportunity-marker-content"><div class="opportunity-icon">📍</div><div class="opportunity-label">Opportunity</div></div>`,
            iconSize: [100, 60],
            iconAnchor: [50, 60]
          })
        });
        
        marker.bindPopup(`
          <div class="popup-content">
            <h3 class="popup-title opportunity-title">📍 Opportunity Zone</h3>
            <div class="popup-info">
              <div class="info-row"><strong>No barbershops within:</strong> ${searchRadius.value}km</div>
              <div class="info-row"><strong>Nearest barbershop:</strong> ${zone.nearestDistance.toFixed(2)}km away</div>
              <div class="info-row"><strong>Coordinates:</strong> ${zone.lat.toFixed(4)}, ${zone.lng.toFixed(4)}</div>
              <div class="opportunity-note">💡 This area has low competition and could be a good location for a new barbershop!</div>
            </div>
          </div>
        `);
        
        opportunityClusterGroup.value!.addLayer(marker);
      });
      
      if (!map.hasLayer(opportunityClusterGroup.value)) {
        map.addLayer(opportunityClusterGroup.value);
      }
    } else {
      if (map.hasLayer(opportunityClusterGroup.value)) {
        map.removeLayer(opportunityClusterGroup.value);
      }
    }
  });
};

// Watch for changes and update markers
watch([filteredBarbershops, userAddedShops, showOpportunityZones, opportunityZones], () => {
  if (leafletMap.value) {
    updateMarkers(leafletMap.value);
  }
}, { deep: true });

// --- Draw Lines Functionality ---
// --- Draw Lines Functionality ---
const savedFeatures = ref<any[]>([]); // Stores GeoJSON features

// Leaflet Draw integration will handle saving
const saveShapeFromDraw = async (layer: any) => {
  const geoJsonFeature = layer.toGeoJSON();
  
  // Add properties
  geoJsonFeature.properties = {
    name: `Shape ${savedFeatures.value.length + 1}`,
    timestamp: Date.now(),
    color: "#3b82f6"
  };

  try {
    const response = await fetch('http://localhost:8080/api/lines', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(geoJsonFeature)
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const savedShape = await response.json();
    console.log("Shape saved successfully:", savedShape);

    // Add to local state
    savedFeatures.value.push(geoJsonFeature);
  } catch (error) {
    console.error("Failed to save shape:", error);
    alert("Failed to save shape. Please check the console.");
  }
};
</script>

<style scoped>
.map-container {
  display: flex;
  height: 100vh;
  width: 100%;
}

.analysis-panel {
  width: 380px;
  background: linear-gradient(180deg, #0f172a 0%, #1e293b 100%);
  color: white;
  padding: 0;
  overflow-y: auto;
  box-shadow: 4px 0 20px rgba(0, 0, 0, 0.4);
  z-index: 1000;
  border-right: 1px solid rgba(148, 163, 184, 0.1);
}

.analysis-panel::-webkit-scrollbar {
  width: 6px;
}

.analysis-panel::-webkit-scrollbar-track {
  background: rgba(15, 23, 42, 0.5);
}

.analysis-panel::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.3);
  border-radius: 3px;
}

.analysis-panel::-webkit-scrollbar-thumb:hover {
  background: rgba(148, 163, 184, 0.5);
}

.panel-title {
  font-size: 1.75rem;
  font-weight: 700;
  margin: 0;
  padding: 24px 24px 20px;
  color: #f8fafc;
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%);
  border-bottom: 1px solid rgba(148, 163, 184, 0.1);
  letter-spacing: -0.5px;
}

.stats-section {
  margin: 0;
  padding: 24px;
  background: rgba(15, 23, 42, 0.3);
}

.stats-section h3,
.filters-section h3,
.distribution-section h3 {
  font-size: 0.875rem;
  margin-bottom: 16px;
  color: #94a3b8;
  text-transform: uppercase;
  letter-spacing: 1px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 8px;
}

.stats-section h3::before,
.filters-section h3::before,
.distribution-section h3::before {
  content: "";
  width: 3px;
  height: 16px;
  background: linear-gradient(180deg, #6366f1, #8b5cf6);
  border-radius: 2px;
}

.stat-card {
  background: linear-gradient(135deg, rgba(30, 41, 59, 0.8) 0%, rgba(15, 23, 42, 0.8) 100%);
  border-radius: 12px;
  padding: 20px;
  margin-bottom: 12px;
  text-align: center;
  border: 1px solid rgba(148, 163, 184, 0.1);
  transition: all 0.3s ease;
  position: relative;
  overflow: hidden;
}

.stat-card::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: linear-gradient(90deg, #6366f1, #8b5cf6, #ec4899);
}

.stat-card:hover {
  transform: translateY(-2px);
  border-color: rgba(99, 102, 241, 0.3);
  box-shadow: 0 8px 20px rgba(99, 102, 241, 0.15);
}

.stat-value {
  font-size: 2.5rem;
  font-weight: 700;
  background: linear-gradient(135deg, #60a5fa 0%, #a78bfa 50%, #f472b6 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  margin-bottom: 6px;
  line-height: 1;
}

.stat-label {
  font-size: 0.75rem;
  color: #cbd5e0;
  text-transform: uppercase;
  letter-spacing: 1px;
  font-weight: 500;
}

.filters-section {
  margin: 0;
  padding: 24px;
  background: rgba(15, 23, 42, 0.2);
  border-top: 1px solid rgba(148, 163, 184, 0.1);
}

.filter-group {
  margin-bottom: 24px;
}

.filter-group label {
  display: block;
  margin-bottom: 10px;
  font-size: 0.875rem;
  color: #e2e8f0;
  font-weight: 500;
}

.slider {
  width: 100%;
  margin-bottom: 10px;
  height: 6px;
  border-radius: 3px;
  background: rgba(30, 41, 59, 0.8);
  outline: none;
  -webkit-appearance: none;
  appearance: none;
}

.slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: linear-gradient(135deg, #6366f1, #8b5cf6);
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(99, 102, 241, 0.4);
  transition: all 0.2s;
}

.slider::-webkit-slider-thumb:hover {
  transform: scale(1.15);
  box-shadow: 0 4px 12px rgba(99, 102, 241, 0.6);
}

.slider::-moz-range-thumb {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: linear-gradient(135deg, #6366f1, #8b5cf6);
  cursor: pointer;
  border: none;
  box-shadow: 0 2px 8px rgba(99, 102, 241, 0.4);
}

.filter-value {
  display: inline-block;
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.2), rgba(139, 92, 246, 0.2));
  padding: 6px 14px;
  border-radius: 20px;
  font-weight: 600;
  color: #a78bfa;
  border: 1px solid rgba(167, 139, 250, 0.3);
  font-size: 0.875rem;
}

.price-range {
  display: flex;
  align-items: center;
  gap: 10px;
}

.price-range span {
  color: #94a3b8;
  font-weight: 500;
}

.price-input {
  flex: 1;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  background: rgba(30, 41, 59, 0.6);
  color: white;
  font-size: 0.9rem;
  transition: all 0.2s;
}

.price-input::placeholder {
  color: #64748b;
}

.price-input:focus {
  outline: none;
  border-color: #6366f1;
  background: rgba(30, 41, 59, 0.8);
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.1);
}

.checkbox-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 160px;
  overflow-y: auto;
  padding: 12px;
  background: rgba(30, 41, 59, 0.6);
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.1);
}

.checkbox-group label {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 0.875rem;
  cursor: pointer;
  margin-bottom: 0;
  padding: 6px;
  border-radius: 6px;
  transition: background 0.2s;
  color: #e2e8f0;
}

.checkbox-group label:hover {
  background: rgba(99, 102, 241, 0.1);
}

.checkbox-group input[type="checkbox"] {
  cursor: pointer;
  width: 18px;
  height: 18px;
  accent-color: #6366f1;
}

.reset-btn {
  width: 100%;
  padding: 12px;
  background: linear-gradient(135deg, #ef4444, #dc2626);
  color: white;
  border: none;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  font-size: 0.9rem;
  box-shadow: 0 4px 12px rgba(239, 68, 68, 0.3);
}

.reset-btn:hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(239, 68, 68, 0.4);
}

.reset-btn:active {
  transform: translateY(0);
}

.opportunity-section {
  margin: 0;
  padding: 24px;
  background: rgba(15, 23, 42, 0.2);
  border-top: 1px solid rgba(148, 163, 184, 0.1);
}

.opportunity-description {
  font-size: 0.875rem;
  color: #cbd5e0;
  margin-bottom: 16px;
  line-height: 1.5;
}

.opportunity-btn {
  width: 100%;
  padding: 12px;
  background: linear-gradient(135deg, #10b981, #059669);
  color: white;
  border: none;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  font-size: 0.9rem;
  box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);
  margin-bottom: 12px;
}

.opportunity-btn:hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(16, 185, 129, 0.4);
}

.opportunity-btn.active {
  background: linear-gradient(135deg, #ef4444, #dc2626);
  box-shadow: 0 4px 12px rgba(239, 68, 68, 0.3);
}

.opportunity-btn.active:hover {
  box-shadow: 0 6px 16px rgba(239, 68, 68, 0.4);
}

.opportunity-count {
  text-align: center;
  padding: 10px;
  background: rgba(16, 185, 129, 0.1);
  border-radius: 6px;
  color: #10b981;
  font-weight: 600;
  font-size: 0.9rem;
  border: 1px solid rgba(16, 185, 129, 0.2);
}

/* Shop Modal Styles */
.shop-modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2000;
  backdrop-filter: blur(4px);
}

.shop-modal {
  background: #1e293b;
  padding: 24px;
  border-radius: 16px;
  width: 100%;
  max-width: 400px;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
  border: 1px solid rgba(148, 163, 184, 0.1);
}

.shop-modal h3 {
  margin-top: 0;
  color: #1e293b;
}

.form-group {
  margin-bottom: 1.5rem;
}

.form-group label {
  display: block;
  margin-bottom: 0.5rem;
  color: #64748b;
  font-size: 0.9rem;
}

.modal-input {
  width: 100%;
  padding: 0.75rem;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  font-size: 1rem;
  transition: border-color 0.2s;
}

.modal-input:focus {
  outline: none;
  border-color: #3b82f6;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 1rem;
}

.cancel-btn {
  padding: 0.75rem 1.5rem;
  background: #f1f5f9;
  color: #64748b;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 600;
  transition: background 0.2s;
}

.cancel-btn:hover {
  background: #e2e8f0;
}

.save-btn {
  border-radius: 8px;
  border: none;
  background: linear-gradient(135deg, #6366f1, #8b5cf6);
  color: white;
  cursor: pointer;
  font-weight: 600;
  box-shadow: 0 4px 12px rgba(99, 102, 241, 0.3);
  transition: all 0.2s;
}

.save-btn:hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(99, 102, 241, 0.4);
}

.shop-marker-content {
  font-size: 24px;
  filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));
  transition: transform 0.2s;
}

.shop-marker-content:hover {
  transform: scale(1.2);
}

.distribution-section {
  margin: 0;
  padding: 24px;
  background: rgba(15, 23, 42, 0.3);
  border-top: 1px solid rgba(148, 163, 184, 0.1);
}

.price-bars {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.price-bar {
  display: flex;
  align-items: center;
  gap: 12px;
}

.bar-label {
  min-width: 70px;
  font-size: 0.8rem;
  color: #cbd5e0;
  font-weight: 500;
}

.bar-container {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  position: relative;
  height: 28px;
  background: rgba(30, 41, 59, 0.5);
  border-radius: 6px;
  padding: 2px;
}

.bar-fill {
  height: 100%;
  background: linear-gradient(90deg, #6366f1 0%, #8b5cf6 50%, #ec4899 100%);
  border-radius: 4px;
  transition: width 0.4s ease;
  box-shadow: 0 2px 8px rgba(99, 102, 241, 0.3);
}

.bar-count {
  font-size: 0.8rem;
  font-weight: 600;
  color: #e2e8f0;
  min-width: 35px;
  text-align: right;
}

.map-wrapper {
  flex: 1;
  position: relative;
}

/* Marker Styles */
.barbershop-marker,
.saved-shop-marker {
  background: transparent !important;
  border: none !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
}

.barbershop-marker .shop-marker-content,
.saved-shop-marker .shop-marker-content {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
}

.marker-content {
  background: white;
  border: 2px solid #2d3748;
  border-radius: 8px;
  padding: 6px 10px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
  text-align: center;
  min-width: 70px;
  position: relative;
}

.marker-content::after {
  content: "";
  position: absolute;
  bottom: -8px;
  left: 50%;
  transform: translateX(-50%);
  width: 0;
  height: 0;
  border-left: 8px solid transparent;
  border-right: 8px solid transparent;
  border-top: 8px solid white;
}

.marker-content.rating-excellent {
  border-color: #48bb78;
  background: linear-gradient(135deg, #f0fff4, #ffffff);
}

.marker-content.rating-good {
  border-color: #4299e1;
  background: linear-gradient(135deg, #ebf8ff, #ffffff);
}

.marker-content.rating-average {
  border-color: #ed8936;
  background: linear-gradient(135deg, #fffaf0, #ffffff);
}

.marker-content.rating-poor {
  border-color: #e53e3e;
  background: linear-gradient(135deg, #fff5f5, #ffffff);
}

.marker-rating {
  font-size: 0.75rem;
  font-weight: bold;
  color: #2d3748;
  margin-bottom: 2px;
}

.marker-price {
  font-size: 0.875rem;
  font-weight: 600;
  color: #1a202c;
}

/* Popup Styles */
.popup-content {
  min-width: 200px;
}

.popup-title {
  font-size: 1.1rem;
  font-weight: bold;
  margin-bottom: 8px;
  color: #1a202c;
}

.popup-rating {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.stars {
  color: #fbbf24;
  font-size: 1rem;
}

.rating-value {
  font-size: 0.9rem;
  color: #4a5568;
  font-weight: 600;
}

.popup-info {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.info-row {
  font-size: 0.875rem;
  color: #2d3748;
  line-height: 1.5;
}

.info-row strong {
  color: #1a202c;
}

/* Cluster Styles */
.marker-cluster,
.marker-cluster-small,
.marker-cluster-medium,
.marker-cluster-large {
  border-radius: 50% !important;
  display: flex !important;
  justify-content: center !important;
  align-items: center !important;
  font-size: 14px !important;
  font-weight: 600 !important;
  color: white !important;
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.5) !important;
  transition: all 0.2s ease-in-out !important;
  cursor: pointer !important;
  line-height: 1 !important;
  background: #4299e1 !important;
}

.marker-cluster:hover,
.marker-cluster-small:hover,
.marker-cluster-medium:hover,
.marker-cluster-large:hover {
  transform: scale(1.1) !important;
  background: #3182ce !important;
}

/* Opportunity Marker Styles */
.opportunity-marker {
  background: transparent !important;
  border: none !important;
}

.opportunity-marker-content {
  background: linear-gradient(135deg, #10b981, #059669);
  border: 3px solid #ffffff;
  border-radius: 12px;
  padding: 8px 12px;
  box-shadow: 0 4px 12px rgba(16, 185, 129, 0.4);
  text-align: center;
  min-width: 100px;
  position: relative;
  animation: pulse-opportunity 2s ease-in-out infinite;
}

.opportunity-marker-content::after {
  content: "";
  position: absolute;
  bottom: -10px;
  left: 50%;
  transform: translateX(-50%);
  width: 0;
  height: 0;
  border-left: 10px solid transparent;
  border-right: 10px solid transparent;
  border-top: 10px solid #10b981;
}

@keyframes pulse-opportunity {
  0%, 100% {
    box-shadow: 0 4px 12px rgba(16, 185, 129, 0.4);
  }
  50% {
    box-shadow: 0 4px 20px rgba(16, 185, 129, 0.6);
  }
}

.opportunity-icon {
  font-size: 1.5rem;
  margin-bottom: 4px;
}

.opportunity-label {
  font-size: 0.75rem;
  font-weight: 700;
  color: white;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.opportunity-title {
  color: #10b981 !important;
}

.opportunity-note {
  margin-top: 12px;
  padding: 10px;
  background: rgba(16, 185, 129, 0.1);
  border-radius: 6px;
  border-left: 3px solid #10b981;
  font-size: 0.875rem;
  color: #1f2937;
  line-height: 1.5;
}

/* Floating Controls */
.floating-controls {
  position: absolute;
  top: 20px;
  right: 20px;
  z-index: 1000; /* Above map controls */
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
}

.float-btn {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.2);
  box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
  font-size: 1.5rem;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
}

.float-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05);
}

.float-btn.active {
  background: #3b82f6;
  color: white;
}

.draw-toolbar {
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(8px);
  border-radius: 12px;
  padding: 0.75rem;
  box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1);
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 150px;
  animation: slideIn 0.2s ease-out;
}

@keyframes slideIn {
  from { opacity: 0; transform: translateY(-10px); }
  to { opacity: 1; transform: translateY(0); }
}

.toolbar-stats {
  font-size: 0.875rem;
  color: #64748b;
  text-align: center;
  padding-bottom: 0.5rem;
  border-bottom: 1px solid #e2e8f0;
}

.toolbar-actions {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
}

.tool-btn {
  flex: 1;
  padding: 0.5rem;
  border: none;
  border-radius: 6px;
  background: #f1f5f9;
  cursor: pointer;
  font-size: 1.2rem;
  transition: background 0.2s;
}

.tool-btn:hover {
  background: #e2e8f0;
}

.tool-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.tool-btn.save {
  background: #dcfce7;
  color: #166534;
}

.tool-btn.save:hover {
  background: #bbf7d0;
}

.tool-btn.cancel {
  background: #fee2e2;
  color: #991b1b;
}

.tool-btn.cancel:hover {
  background: #fecaca;
}

/* Map Cursor Override */
.crosshair-cursor {
  cursor: crosshair !important;
}
</style>
