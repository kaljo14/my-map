import { tr } from '@/language'
import { wording, observationDate } from './businessEvidence'
import { watch, createApp, onBeforeUnmount } from 'vue';
import * as maplibregl from 'maplibre-gl';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Ref } from 'vue';

import i18n from '@/i18n';
import auth from '@/services/auth';
import type { PlaceInstance } from './usePlacesDeckLayer';
import type { Place } from '@/api/places';
import type { ComparisonPin } from '@/composables/useLocationComparison';
import type { ShopLocation } from '@/composables/useShopManagement';
import ShopPopup from '@/components/map/ShopPopup.vue';

// ── Composable ──────────────────────────────────────────────────────────────

export function useMapMarkers(
  mapInstance: Ref<MapLibreMap | null>,
  opts: {
    userAddedShops: Ref<ShopLocation[]>;
    newShopPin: Ref<{ lat: number; lng: number } | null>;
    comparisonPins: Ref<ComparisonPin[]>;
    removeComparisonPin: (id: string) => void;
    confirmDelete: (shop: Place) => void;
  },
) {
  const { isAuthenticated } = auth;

  // Internal marker caches
  const comparisonMarkers = new Map<string, maplibregl.Marker>();
  const userShopMarkerCache = new Map<string, maplibregl.Marker>();
  let activeShopPopup: maplibregl.Popup | null = null;
  let newShopPinMarker: maplibregl.Marker | null = null;

  // ── Shop popup ──────────────────────────────────────────────────────────

  function openShopPopup(
    place: Place,
    lngLat: maplibregl.LngLat,
    inst: PlaceInstance,
  ) {
    const el = document.createElement('div');
    const app = createApp(ShopPopup, {
      shop: place,
      category: inst.config.category,
      canDelete: isAuthenticated.value && inst.config.category === 'barbershop' && !!place.place_id,
      onDelete: (s: Place) => {
        if (inst.config.category === 'barbershop') {
          activeShopPopup?.remove();
          opts.confirmDelete(s);
        }
      },
    });
    app.use(i18n);
    app.mount(el);
    activeShopPopup?.remove();
    activeShopPopup = new maplibregl.Popup({ maxWidth: 'min(315px, 87vw)', offset: 16, closeButton: true })
      .setLngLat(lngLat)
      .setDOMContent(el)
      .addTo(mapInstance.value!);
    const popup = activeShopPopup;
    const stop = watch(() => inst.visible && inst.filteredPlaces.includes(place), shown => {
      if (!shown) popup.remove();
    });
    popup.once('close', () => { stop(); app.unmount(); });
  }

  // ── User-added shops sync ───────────────────────────────────────────────

  function syncUserAddedShops(map: MapLibreMap) {
    const current = new Set(opts.userAddedShops.value.map(s => s.place_id));

    // Add new
    for (const shop of opts.userAddedShops.value) {
      const key = shop.place_id;
      if (userShopMarkerCache.has(key)) continue;
      const el = document.createElement('button');
      el.type = 'button';
      el.title = shop.name;
      el.className = 'shop-marker-wrapper saved-shop-marker';
      el.style.cssText = 'cursor:pointer;transform:translate(-50%,-100%);background:transparent;padding:0;border:0';
      el.innerHTML = '<div class="shop-pin-marker"><div class="shop-pin-head"><span class="material-symbols-outlined">content_cut</span></div></div>';
      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([shop.lng, shop.lat])
        .addTo(map);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        activeShopPopup?.remove();
        const card = document.createElement('div');
        card.style.cssText = 'color:#172033;overflow-wrap:anywhere';
        const title = document.createElement('strong');
        title.textContent = shop.name;
        const source = document.createElement('p');
        source.textContent = wording('Added manually', 'Добавен ръчно') + ' · ' + observationDate(new Date(shop.timestamp).toString());
        card.append(title, source);
        activeShopPopup = new maplibregl.Popup()
          .setLngLat([shop.lng, shop.lat])
          .setDOMContent(card)
          .addTo(map);
      });
      userShopMarkerCache.set(key, marker);
    }

    // Remove stale
    for (const [key, marker] of userShopMarkerCache) {
      if (!current.has(key)) {
        marker.remove();
        userShopMarkerCache.delete(key);
      }
    }
  }

  // ── New shop pin sync ───────────────────────────────────────────────────

  function syncNewShopPin(map: MapLibreMap) {
    if (opts.newShopPin.value) {
      if (!newShopPinMarker) {
        const el = document.createElement('div');
        el.className = 'shop-marker-wrapper new-shop-marker';
        el.style.cssText = 'transform:translate(-50%,-100%)';
        el.innerHTML = '<div class="shop-pin-marker"><div class="shop-pin-head new-pin"><span class="material-symbols-outlined">location_on</span></div></div>';
        newShopPinMarker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([opts.newShopPin.value.lng, opts.newShopPin.value.lat])
          .addTo(map);
      } else {
        newShopPinMarker.setLngLat([opts.newShopPin.value.lng, opts.newShopPin.value.lat]);
      }
    } else if (newShopPinMarker) {
      newShopPinMarker.remove();
      newShopPinMarker = null;
    }
  }

  // ── Comparison pin markers ──────────────────────────────────────────────

  function addComparisonMarker(pin: ComparisonPin, map: MapLibreMap) {
    const el = document.createElement('div');
    el.className = 'comparison-pin-marker';
    el.dataset.pinId = pin.id;
    el.style.cssText = 'cursor:pointer;transform:translate(-50%,-100%)';
    el.innerHTML = `<div class="comparison-pin-dot dot-${pin.index}"><span style="transform:rotate(45deg);display:block">${pin.index}</span></div>`;
    el.title = tr('Remove pin');
    el.addEventListener('click', (evt) => {
      evt.stopPropagation();
      opts.removeComparisonPin(pin.id);
    });
    const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
      .setLngLat([pin.lng, pin.lat])
      .addTo(map);
    comparisonMarkers.set(pin.id, marker);
  }

  // Keep the marker number and color aligned with the sidebar and shared links after removal.
  watch(opts.comparisonPins, (newPins) => {
    for (const [id, marker] of comparisonMarkers) {
      const pin = newPins.find(p => p.id === id);
      if (!pin) {
        marker.remove();
        comparisonMarkers.delete(id);
        continue;
      }
      const dot = marker.getElement().querySelector('.comparison-pin-dot');
      if (dot?.firstElementChild) {
        dot.className = 'comparison-pin-dot dot-' + pin.index;
        dot.firstElementChild.textContent = String(pin.index);
      }
    }
  });

  /** Attach to map's render event to keep DOM markers in sync */
  function syncMarkers(map: MapLibreMap) {
    syncUserAddedShops(map);
    syncNewShopPin(map);
  }

  onBeforeUnmount(() => {
    activeShopPopup?.remove();
    newShopPinMarker?.remove();
    comparisonMarkers.forEach(marker => marker.remove());
    userShopMarkerCache.forEach(marker => marker.remove());
    comparisonMarkers.clear();
    userShopMarkerCache.clear();
  });

  return {
    openShopPopup,
    addComparisonMarker,
    syncMarkers,
  };
}
