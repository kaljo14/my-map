import { onScopeDispose, ref, watch, type Ref } from 'vue';
import * as maplibregl from 'maplibre-gl';
import type { Map as MapLibreMap } from 'maplibre-gl';

export interface GeocodingResult {
  name: string;
  street?: string;
  city?: string;
  country?: string;
  lat: number;
  lng: number;
  displayName: string;
}

const PHOTON_BASE = 'https://photon.komoot.io/api/';
const SOFIA_LAT = 42.6977;
const SOFIA_LNG = 23.3219;
const DEBOUNCE_MS = 300;
const RESULT_LIMIT = 5;

function formatResult(feature: any): GeocodingResult {
  const props = feature.properties ?? {};
  const [lng, lat] = feature.geometry.coordinates;
  const parts = [props.name, props.street, props.city ?? props.state, props.country].filter(Boolean);
  return {
    name: props.name ?? '',
    street: props.street,
    city: props.city ?? props.state,
    country: props.country,
    lat,
    lng,
    displayName: parts.join(', '),
  };
}

export function useGeocoding(mapInstance: Ref<MapLibreMap | null>) {
  const query = ref('');
  const results = ref<GeocodingResult[]>([]);
  const isLoading = ref(false);
  const isOpen = ref(false);

  let debounceTimer: ReturnType<typeof setTimeout>;
  let abortController: AbortController | null = null;
  let selectedAddress = '';
  let marker: maplibregl.Marker | null = null;

  async function search(q: string) {
    const controller = new AbortController();
    abortController = controller;
    isLoading.value = true;
    try {
      const params = new URLSearchParams({
        q,
        lang: 'en',
        limit: String(RESULT_LIMIT),
        lat: String(SOFIA_LAT),
        lon: String(SOFIA_LNG),
        bbox: '23.18,42.60,23.50,42.80',
      });
      const res = await fetch(`${PHOTON_BASE}?${params}`, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (abortController !== controller) return;
      results.value = (data.features ?? []).map(formatResult);
      isOpen.value = isOpen.value && results.value.length > 0;
    } catch (e: any) {
      if (e.name !== 'AbortError') {
        console.warn('[Geocoding] search failed:', e);
      }
    } finally {
      if (abortController === controller) {
        abortController = null;
        isLoading.value = false;
      }
    }
  }

  watch(query, (q) => {
    clearTimeout(debounceTimer);
    abortController?.abort();
    abortController = null;
    isLoading.value = false;
    results.value = [];
    const address = q.trim();
    const isSelection = q === selectedAddress;
    if (!isSelection) selectedAddress = '';
    isOpen.value = !isSelection && address.length >= 2;
    if (isOpen.value) debounceTimer = setTimeout(() => search(address), DEBOUNCE_MS);
  });

  function selectResult(result: GeocodingResult) {
    const map = mapInstance.value;
    if (!map) return;

    selectedAddress = result.displayName;
    query.value = selectedAddress;
    results.value = [];
    isOpen.value = false;

    map.flyTo({ center: [result.lng, result.lat], zoom: 16 });

    if (!marker) {
      const el = document.createElement('div');
      el.className = 'geocoding-marker';
      el.innerHTML =
        '<div class="geocoding-marker-dot">' +
        '<span class="material-symbols-outlined" style="transform:rotate(45deg);color:#fff;font-size:16px">search</span>' +
        '</div>';
      marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([result.lng, result.lat])
        .addTo(map);
    } else {
      marker.setLngLat([result.lng, result.lat]);
    }
  }

  function clearSearch() {
    selectedAddress = '';
    query.value = '';
    results.value = [];
    isOpen.value = false;
    abortController?.abort();
    if (marker) {
      marker.remove();
      marker = null;
    }
  }

  onScopeDispose(() => {
    clearTimeout(debounceTimer);
    abortController?.abort();
    marker?.remove();
  });

  return {
    query,
    results,
    isLoading,
    isOpen,
    selectResult,
    clearSearch,
  };
}
