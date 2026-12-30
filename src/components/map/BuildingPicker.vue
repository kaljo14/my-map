<template>
  <section class="picker" :aria-label="tr('Building selection')">
    <PanelHeader
      icon="domain"
      :title="selected ? tr('Selected building') : tr('Choose on map')"
      close-title="Close building picker"
      @close="emit('close')"
    />
    <div ref="scroll" class="scroll">
      <div v-if="review?.resolution && !area" class="body">
        <RentalReview
          :key="review.source + ':' + review.offer_id"
          :offer="review"
          :sale="rentals.sale"
          :begin-choice="beginChoice"
          :refresh="refreshReview"
          @end="rentals.inspect()"
          :building="cadastralBuilding"
          :units="panel?.units"
          :unit="panel?.unit"
          @open="navigate"
          @pin="showPin"
          @choose="panel?.choose($event)"
        />
        <small v-if="navigationStatus" role="status">{{ navigationStatus }}</small>
      </div>
      <div v-if="!selected" class="body">
        <p role="status">{{ message }}</p>
        <MapLoader v-if="loadingFootprints" variant="inline" :label="t('cadastre.loadingDetails')" />
        <small v-if="coverageEmpty">{{ t('cadastre.noCoverage') }}</small>
        <small v-if="cadastrePartial">{{ t('cadastre.zoomForMore') }}</small>
        <button v-if="cadastreFailed" type="button" @click="loadCadastre">{{ t('cadastre.retryMap') }}</button>
        <button v-if="zoom < minimumZoom" class="action" @click="map.easeTo({ zoom: 17 })">
          <span class="material-symbols-outlined">zoom_in</span> {{ tr('Zoom to buildings') }}
        </button>
      </div>
      <template v-else>
        <div v-if="!area && panel?.unit" class="summary" aria-live="polite">
          <StatItem :label="t('cadastre.area')">{{
            panel.unit.area == null ? t('cadastre.unknown') : n(panel.unit.area) + tr(' m²')
          }}</StatItem>
          <StatItem :label="t('cadastre.floor')">{{ panel.unit.floor || '—' }}</StatItem>
        </div>
        <div v-else class="summary">
          <StatItem :label="tr('Within 1 km')">{{ nearby.length }}</StatItem>
          <StatItem :label="tr('Nearest place')">{{ nearby[0] ? Math.round(nearby[0].metres) + tr(' m') : '—' }}</StatItem>
        </div>
        <div class="body">
          <div class="tabs">
            <button :aria-pressed="!area" @click="focus(false)">{{ tr('Property') }}</button>
            <button :aria-pressed="area" @click="focus(true)">{{ tr('Area · 1 km') }}</button>
          </div>
          <details v-if="!area && !review && prospects.length" class="offers prospects">
            <summary>
              {{ prospects.length }} {{ tr('nearby rental') }} {{ prospects.length === 1 ? tr('pin') : tr('pins') }} {{ tr('· unverified') }}
            </summary>
            <article v-for="{ offer, candidate } in prospects" :key="offer.source + ':' + offer.offer_id">
              <strong>{{ tr(category(offer)) }} · {{ areaLabel(offer) }} · {{ rentLabel(offer) }}</strong>
              <TimeOnMarket :offer="offer" />
              <small
                >{{ candidate.covers ? tr('Pin inside outline') : candidate.distance + tr(' m away') }} ·
                {{ offer.resolution?.candidates.length }} {{ tr('possible buildings') }}</small
              >
              <button @click="rentals.inspect(offer, candidate.building_id)">
                {{ tr('Review') }} {{ portalName(offer.source) }} {{ tr('listing →') }}
              </button>
            </article>
          </details>
          <CadastralProperty
            :initial="initial"
            :initial-unit="initialUnit"
            :linked-units="linkedUnits"
            ref="panel"
            @floor="picker.showFloor"
            :active="!area"
            v-if="cadastralBuilding"
            v-show="!area"
            :building="cadastralBuilding"
            @address="cadastreAddress = $event"
          />
          <template v-if="!area">
            <section v-if="!rentals.sale && rentals.showAdresLocations && cadastralBuilding" class="offers">
              <strong>{{ tr('Confirmed rentals (') }}{{ cards.length }})</strong>
              <small v-if="!cards.length">{{ tr('No confirmed offers in the current filters.') }}</small>
              <article v-for="o in cards" :key="o.source + ':' + o.offer_id">
                <button
                  v-if="o.resolution?.unit_id && !panel?.unit"
                  @click="panel?.choose(o.resolution.unit_id)"
                >
                  {{ tr('Open unit') }} {{ o.resolution.unit_id }} →
                </button>
                <small v-if="!o.resolution?.unit_id">{{ tr('Building only') }}</small>
                <b>{{ rentLabel(o) }} {{ tr('· Listed') }} {{ areaLabel(o) }}</b>
                <TimeOnMarket :offer="o" />
                <small>{{ tr(category(o)) }} {{ tr('· VAT') }} {{ tr(o.vat || 'unknown') }}</small>
                <a :href="addressLink(o.url)" target="_blank" rel="noopener noreferrer"
                  >{{ portalName(o.source) }} ↗</a
                >
                <small v-if="o.scraped_at">{{ tr('Seen') }} {{ sofiaDate(o.scraped_at) }}</small>
                <details>
                  <summary>{{ tr('Rent history') }}</summary>
                  <p v-for="h in o.history" :key="h.observed_at">
                    {{ sofiaDate(h.observed_at) }} · {{ rentLabel(h) }}
                  </p>
                </details>
              </article>
            </section>
            <p class="coordinates">
              <span class="material-symbols-outlined">location_on</span> {{ currentPin.lat.toFixed(6) }},
              {{ currentPin.lng.toFixed(6) }}
            </p>
            <button v-if="businessSelector && isAuthenticated" class="action" @click="emit('retail', currentPin, cadastreAddress)">
              <span class="material-symbols-outlined">add</span> {{ t('analysis.settings.addPropertyHere') }}
            </button>
          </template>
          <template v-else>
            <p v-if="!nearby.length">{{ tr('No places nearby. Try enabling more layers in the sidebar.') }}</p>
            <template v-else>
              <p>{{ tr('Nearest places and offers from visible layers. Pin locations may be approximate.') }}</p>
              <button
                v-for="(place, i) in nearby.slice(0, 12)"
                :key="i"
                class="place"
                @click="map.easeTo({ center: [place.lng, place.lat], zoom: 17 })"
              >
                <span>{{ place.label }}</span
                ><b>{{ Math.round(place.metres) }} {{ tr('m') }}</b>
              </button>
            </template>
          </template>
        </div>
      </template>
    </div>
    <footer>
      <span>{{ t('cadastre.sourceLabel') }}</span>
      <button v-if="selected" @click="clear()">
        <span class="material-symbols-outlined">close</span> {{ tr('Clear selection') }}
      </button>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { businessSelector } from '@/businessSelector'
import { tr } from '@/language'
import TimeOnMarket from '@/components/TimeOnMarket.vue'
import MapLoader from '@/components/ui/MapLoader.vue'
import { computed, watch, onBeforeUnmount, ref, shallowRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { LngLat, LngLatBounds, type Map as LibreMap, type MapMouseEvent } from 'maplibre-gl';
import CadastralProperty from './CadastralProperty.vue';
import RentalReview from './RentalReview.vue';
import { useLayerStore } from '@/stores/layerStore';
import {
  nearbyOffers,
  addressLink,
  areaLabel,
  category,
  portalName,
  rentLabel,
  sofiaDate,
  type Candidate,
} from '@/api/adresLocations';
import {
  getRentalArea,
  getCadastralBuilding,
  type CadastralBuilding,
  getCadastreFootprints,
  type CadastralBuildingKey,
} from '@/api/cadastre';
import PanelHeader from '@/components/ui/PanelHeader.vue';
import StatItem from '@/components/ui/StatItem.vue';
import { isAuthenticated } from '@/services/auth';
import { createPicker, distance, minimumZoom, type Location } from '@/composables/buildingPicker';

const props = defineProps<{ map: LibreMap; places: (Location & { label: string })[] }>();
const emit = defineEmits<{ close: []; retail: [Location, string?] }>();
const map = props.map;
const { t, n } = useI18n();
const picker = createPicker(map);
const panel = ref<InstanceType<typeof CadastralProperty>>();
const cadastralBuilding = shallowRef<CadastralBuildingKey>();
const cadastreAddress = ref<string>();
const loadingFootprints = ref(false);
const coverageEmpty = ref(false);
const cadastrePartial = ref(false);
const cadastreFailed = ref(false);
let viewportRequest: AbortController | undefined;
const zoom = ref(map.getZoom());
const area = ref(false);
const selected = shallowRef<Location>();
const missed = ref(false);
const currentPin = computed(() => selected.value!);
const scroll = ref<HTMLElement>();
const layers = useLayerStore();
const rentals = layers.adresLocations;
async function refreshReview() {
  await rentals.refresh(layers.mapInstance, true);
  return !rentals.failed;
}
const review = computed(() => rentals.currentOffer);
const prospects = computed(() =>
  !rentals.sale && rentals.showAdresLocations && cadastralBuilding.value && !panel.value?.unit
    ? nearbyOffers(rentals.filtered, cadastralBuilding.value)
    : [],
);
const linked = computed(() =>
  !rentals.sale && rentals.showAdresLocations && cadastralBuilding.value
    ? rentals.filtered.filter(
        (o) =>
          o.resolution?.version === cadastralBuilding.value?.version &&
          o.resolution?.building_id === cadastralBuilding.value?.building_id,
      )
    : [],
);
const linkedUnits = computed(() =>
  linked.value.flatMap((o) => (o.resolution?.unit_id ? [o.resolution.unit_id] : [])),
);
const cards = computed(() =>
  panel.value?.unit
    ? linked.value.filter((o) => o.resolution?.unit_id === panel.value?.unit?.id)
    : linked.value,
);
const initial = shallowRef<CadastralBuilding>();
const initialUnit = ref<string>();
const navigationStatus = ref('');
let navigation: AbortController | undefined;
function beginChoice() {
  navigation?.abort();
  navigationStatus.value = '';
  navigation = new AbortController();
  return navigation;
}
function cancelNavigation() {
  navigation?.abort();
  navigationStatus.value = '';
  initial.value = undefined;
  initialUnit.value = undefined;
}
async function navigate(target: Pick<Candidate, 'building_id' | 'lat' | 'lng'>, unitId?: string) {
  const r = review.value?.resolution;
  if (r) await openBuilding(target, r.version, unitId);
}
async function openBuilding(target: Location & { building_id: string }, version: string, unitId?: string) {
  clear(false);
  const task = new AbortController();
  navigation = task;
  navigationStatus.value = tr('Opening building…');
  try {
    const key = { building_id: target.building_id, version };
    const detail = await getCadastralBuilding(key, AbortSignal.any([task.signal, AbortSignal.timeout(10000)]));
    if (task.signal.aborted) return;
    if (detail.building_id !== key.building_id || detail.version !== key.version) throw Error();
    if (unitId && !detail.units.some((u) => u.id === unitId)) throw Error();
    const pin = picker.openBuilding(detail, target);
    if (!pin) throw Error();
    initial.value = detail;
    initialUnit.value = unitId;
    selected.value = pin;
    cadastralBuilding.value = key;
    focus(false);
    navigationStatus.value = '';
  } catch {
    if (!task.signal.aborted)
      navigationStatus.value = tr('Property unavailable. Refresh the listings and try again.');
  }
}
async function showPin() {
  const o = review.value;
  clear(false);
  picker.district();
  // The area endpoint only accepts records with no stored coordinates.
  if (o?.hiddenPin) {
    navigationStatus.value = tr('Portal pin hidden · ') + tr(o.hiddenPin);
    return;
  }
  if (rentals.sale && o?.lat == null) return;
  if (o?.source && o.lat == null) {
    const task = new AbortController();
    navigation = task;
    navigationStatus.value = tr('Finding neighborhood…');
    try {
      const result = await getRentalArea(
        o.source,
        o.offer_id,
        AbortSignal.any([task.signal, AbortSignal.timeout(8000)]),
      );
      if (task.signal.aborted) return;
      if (!result.features.length) throw Error();
      const bounds = new LngLatBounds();
      for (const { geometry } of result.features) {
        const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
        for (const polygon of polygons) for (const [x, y] of polygon[0]!) bounds.extend([x!, y!]);
      }
      picker.district(result);
      const mobile = map.getContainer().clientWidth < 768;
      map.fitBounds(bounds, {
        duration: 650,
        maxZoom: 16,
        padding: {
          top: 80,
          left: 28,
          right: mobile ? 28 : 360,
          bottom: mobile ? Math.round(map.getContainer().clientHeight * 0.48) + 80 : 50,
        },
      });
      navigationStatus.value =
        tr('SofiaPlan · ') +
        (result.features.every((f) => f.properties.exact) ? tr('Neighborhood only') : tr('Wider search area')) +
        ' · ' +
        result.features.map((f) => f.properties.label).join(', ');
    } catch {
      if (!task.signal.aborted) navigationStatus.value = tr('No neighborhood outline available.');
    }
    return;
  }
  if (o?.lat != null && o.lng != null)
    map.easeTo({
      center: [o.lng, o.lat],
      zoom: 18,
      offset: map.getContainer().clientWidth < 768 ? [0, -130] : [-155, 0],
    });
}
const nearby = computed(() => {
  const origin = selected.value && currentPin.value;
  return origin
    ? props.places
        .map((p) => ({ ...p, metres: distance(origin, p) }))
        .filter((p) => p.metres <= 1000)
        .sort((a, b) => a.metres - b.metres)
    : [];
});
const message = computed(() => {
  if (navigationStatus.value) return navigationStatus.value;
  if (zoom.value < minimumZoom) return tr('Search for an address or zoom in to see buildings.');
  return missed.value
    ? tr('No footprint at that point. Try a highlighted building.')
    : tr('Tap a highlighted building to inspect it.');
});
function focus(showArea: boolean) {
  if (!selected.value) return;
  const p = currentPin.value;
  area.value = showArea;
  picker.area(showArea ? p : undefined);
  const center: [number, number] = [p.lng, p.lat];
  const mobile = map.getContainer().clientWidth < 768;
  const padding = mobile
    ? { top: 60, left: 16, right: 16, bottom: Math.min(340, map.getContainer().clientHeight * 0.45) }
    : { top: 60, left: 40, right: 370, bottom: 40 };
  if (showArea)
    map.fitBounds(LngLatBounds.fromLngLat(new LngLat(p.lng, p.lat), 1000), { padding, maxZoom: 16 });
  else if (cadastralBuilding.value && picker.selectedShape) {
    const bounds = new LngLatBounds();
    for (const point of picker.selectedShape.coordinates[0]!) {
      bounds.extend([point[0]!, point[1]!]);
    }
    const height = map.getContainer().clientHeight;
    map.fitBounds(bounds, {
      padding: mobile ? { ...padding, bottom: Math.round(height * 0.48) + 76 } : padding,
      maxZoom: 20,
      duration: 650,
    });
  } else map.easeTo({ center, zoom: 18, offset: mobile ? [0, -100] : [-155, 0] });
}
function clear(zoomIn = true) {
  cancelNavigation();
  cadastralBuilding.value = undefined;
  cadastreAddress.value = undefined;
  selected.value = undefined;
  missed.value = false;
  area.value = false;
  picker.clear();
  if (zoomIn && zoom.value < minimumZoom) map.easeTo({ zoom: 17 });
}
function click(e: MapMouseEvent) {
  cancelNavigation();
  if (map.getZoom() < minimumZoom) {
    if (!selected.value) map.easeTo({ center: e.lngLat, zoom: 17 });
    return;
  }
  if (!area.value && panel.value?.pick(e.lngLat)) return;
  const next = picker.select(e.point, e.lngLat);
  selected.value = next;
  const building = picker.selectedCadastre;
  if (
    building?.building_id !== cadastralBuilding.value?.building_id ||
    building?.version !== cadastralBuilding.value?.version
  ) {
    picker.showFloor();
    cadastreAddress.value = undefined;
    cadastralBuilding.value = building;
  }
  area.value = false;
  missed.value = !next;
  if (next) focus(false);
}
function move(e: MapMouseEvent) {
  const hit = picker.hit(e.point, e.lngLat);
  map.getCanvas().style.cursor = hit ? 'pointer' : '';
  picker.outline(hit);
}
function leave() {
  map.getCanvas().style.cursor = '';
  picker.outline();
}
function updateZoom() {
  zoom.value = map.getZoom();
}
async function loadCadastre() {
  viewportRequest?.abort();
  loadingFootprints.value = false;
  coverageEmpty.value = false;
  cadastrePartial.value = false;
  cadastreFailed.value = false;
  const bounds = map.getBounds();
  const west = Math.max(bounds.getWest(), 22),
    south = Math.max(bounds.getSouth(), 41);
  const east = Math.min(bounds.getEast(), 29),
    north = Math.min(bounds.getNorth(), 45);
  if (map.getZoom() < minimumZoom || east <= west || north <= south) {
    picker.setCadastre();
    return;
  }
  if (east - west > 0.1 || north - south > 0.08) {
    picker.setCadastre();
    cadastrePartial.value = true;
    return;
  }
  const task = new AbortController();
  viewportRequest = task;
  loadingFootprints.value = true;
  try {
    const footprints = await getCadastreFootprints(
      [west, south, east, north],
      AbortSignal.any([task.signal, AbortSignal.timeout(10000)]),
    );
    if (task.signal.aborted) return;
    picker.setCadastre(footprints);
    coverageEmpty.value = !footprints.features.length;
    cadastrePartial.value = footprints.partial;
  } catch {
    if (task.signal.aborted) return;
    picker.setCadastre();
    cadastreFailed.value = true;
  } finally {
    if (!task.signal.aborted) loadingFootprints.value = false;
  }
}
function escape(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close');
}
watch(
  [
    () => rentals.request,
    () => review.value?.resolution?.fingerprint,
    () => review.value?.resolution?.revision,
  ],
  (_, prev) => {
    const r = review.value?.resolution;
    scroll.value?.scrollTo(0, 0);
    picker.district();
    picker.highlightCandidates(r?.candidates.map((c) => c.building_id) ?? []);
    if (!r) {
      if (prev?.[1] && (rentals.request || navigationStatus.value)) clear();
      return;
    }
    if (r.building_id && r.lat != null && r.lng != null) {
      void navigate({ building_id: r.building_id, lat: r.lat, lng: r.lng }, r.unit_id);
    } else {
      const candidate = r.candidates.find((c) => c.building_id === rentals.request?.candidate);
      if (candidate) void navigate(candidate);
      else void showPin();
    }
  },
  { immediate: true },
);
map.on('zoom', updateZoom);
map.on('mousemove', move);
map.on('mouseout', leave);
map.on('moveend', loadCadastre);
void loadCadastre();
window.addEventListener('keydown', escape);
onBeforeUnmount(() => {
  navigation?.abort();
  viewportRequest?.abort();
  map.off('moveend', loadCadastre);
  window.removeEventListener('keydown', escape);
  map.off('zoom', updateZoom);
  map.off('mousemove', move);
  map.off('mouseout', leave);
  if (map.getStyle()) {
    leave();
    picker.destroy();
  }
});
const buildingLink = computed(() => cadastralBuilding.value && selected.value ? {
  building: cadastralBuilding.value.building_id, version: cadastralBuilding.value.version,
  unit: panel.value?.unit?.id, point: JSON.stringify([[selected.value.lng, selected.value.lat]]),
} : undefined);
defineExpose({ click, openBuilding, buildingLink });
</script>

<style scoped>
.scroll {
  overflow: auto;
  min-height: 0;
}
.prospects {
  color: var(--color-text);
}
.prospects summary {
  cursor: pointer;
  color: var(--color-accent);
}
.offers,
.offers article {
  display: grid;
  gap: 6px;
  font-size: 13px;
}
.offers article {
  border-top: 1px solid var(--color-border);
  padding: 8px 0;
}
.offers a,
.offers button {
  color: var(--color-accent);
}
small {
  color: var(--color-muted-light);
}
.body > * {
  flex-shrink: 0;
}

.picker {
  position: absolute;
  bottom: 36px;
  right: 16px;
  width: min(300px, calc(100% - 32px));
  z-index: 950;
  background: var(--color-bg);
  color: var(--color-text);
  border: 1px solid var(--color-border);
  border-radius: 14px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  max-height: calc(100% - 110px);
}
.picker :deep(.header-icon) {
  color: var(--color-accent);
}
.summary,
footer,
.tabs,
button,
.coordinates {
  display: flex;
  align-items: center;
}
.summary {
  padding: 14px 0;
  border-bottom: 1px solid var(--color-border);
  --stat-value-color: var(--color-accent);
  --stat-value-size: 1rem;
  --stat-label-size: 0.64rem;
  --stat-label-transform: uppercase;
  --stat-label-spacing: 0.5px;
  --stat-label-gap: 4px;
}
.summary > * {
  flex: 1;
}
.summary > * + * {
  border-left: 1px solid var(--color-border);
}
.body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow: auto;
  padding: 14px;
}
p {
  margin: 0;
  color: var(--color-muted-light);
  font-size: 0.8rem;
  line-height: 1.55;
}
button {
  justify-content: center;
  gap: 5px;
  padding: 8px;
  font-size: 0.78rem;
  color: var(--color-muted-light);
  background: transparent;
}
button:hover {
  color: var(--color-text);
  border-color: var(--color-border);
}
.body .material-symbols-outlined,
footer .material-symbols-outlined {
  font-size: 16px;
}
.coordinates {
  gap: 6px;
  font-variant-numeric: tabular-nums;
}
.coordinates span,
.place b {
  color: var(--color-accent);
}
.tabs {
  gap: 4px;
  background: rgba(245, 240, 232, 0.04);
  border-radius: 9px;
  padding: 3px;
}
.tabs button {
  flex: 1;
}
.action,
button[aria-pressed='true'] {
  color: var(--color-accent);
  background: rgba(217, 119, 87, 0.12);
  border-color: rgba(217, 119, 87, 0.3);
}
.action:hover,
button[aria-pressed='true']:hover {
  border-color: var(--color-accent);
}
.place {
  justify-content: space-between;
  text-align: left;
  border: 1px solid var(--color-border);
}
.place:hover {
  background: rgba(245, 240, 232, 0.05);
}
.place b {
  white-space: nowrap;
  font-weight: 600;
}
footer {
  justify-content: space-between;
  border-top: 1px solid var(--color-border);
  padding: 10px 14px;
  font-size: 0.72rem;
  color: var(--color-muted);
  flex-shrink: 0;
}
footer button {
  padding: 4px 6px;
}
@media (max-width: 767px), (pointer: coarse) {
  .picker {
    bottom: max(34px, env(safe-area-inset-bottom));
    max-height: 48%;
    right: 12px;
  }
}
</style>
