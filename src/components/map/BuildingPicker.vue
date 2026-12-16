<template>
  <section class="picker" aria-label="Building selection">
    <PanelHeader
      icon="domain"
      :title="selected ? 'Selected building' : 'Choose on map'"
      close-title="Close building picker"
      @close="emit('close')"
    />
    <div v-if="!selected" class="body">
      <p role="status">{{ message }}</p>
      <button v-if="picker.hasBase && zoom < minimumZoom" class="action" @click="map.easeTo({ zoom: 17 })">
        <span class="material-symbols-outlined">zoom_in</span> Zoom to buildings
      </button>
    </div>
    <template v-else>
      <div class="summary">
        <StatItem label="Within 1 km">{{ nearby.length }}</StatItem>
        <StatItem label="Nearest place">{{
          nearby[0] ? Math.round(nearby[0].metres) + ' m' : '—'
        }}</StatItem>
      </div>
      <div class="body">
        <div class="tabs">
          <button :aria-pressed="!area" @click="focus(false)">Property</button>
          <button :aria-pressed="area" @click="focus(true)">Area · 1 km</button>
        </div>
        <template v-if="!area">
          <div class="identity" aria-live="polite">
            <strong>{{
              mapped?.address ||
              property?.address ||
              property?.nearbyAddress ||
              property?.name ||
              (loading ? 'Looking up address…' : 'Address unavailable')
            }}</strong>
            <small v-if="!mapped?.address && !property?.address && property?.nearbyAddress"
              >Nearby address · approximate</small
            >
            <small v-else-if="property?.name && property.address">{{ property.name }}</small>
            <p v-if="facts">{{ facts }}</p>
            <a
              v-if="property?.osmId"
              :href="'https://www.openstreetmap.org/way/' + property.osmId"
              target="_blank"
              rel="noopener noreferrer"
              >OpenStreetMap building ↗</a
            >
          </div>
          <button v-if="failed" @click="loadProperty">Lookup unavailable · Retry</button>
          <label v-if="property?.units.length" class="field"
            >Mapped units and entrances
            <select v-model="index" @change="chooseMapped">
              <option :value="-1">Building only</option>
              <option v-for="(u, i) in property.units" :key="i" :value="i">
                {{ u.label }}{{ u.level ? ' · Level ' + u.level : '' }}
              </option>
            </select>
          </label>
          <small v-else-if="!loading && !failed">No mapped unit or entrance found here.</small>
          <div v-if="side" class="side">
            <span class="material-symbols-outlined">explore</span>
            <div>
              <strong>{{ side.direction }} side</strong> <small>{{ sideNote }}</small>
            </div>
          </div>
          <p v-if="mapped?.shape">Highlighted outline from OpenStreetMap.</p>
          <div v-if="saved.length" class="saved">
            <small>Marked until you close the picker</small>
            <div v-for="(u, i) in saved" :key="i" class="saved-row">
              <button @click="showMark(u)">{{ u.label }}</button>
              <button :aria-label="'Remove ' + u.label" @click="removeMark(i)">Remove</button>
            </div>
          </div>
          <template v-if="editing">
            <label class="field"
              >Apartment or shop
              <input v-model.trim="manualLabel" maxlength="60" placeholder="e.g. Apt 12 · floor 3" />
            </label>
            <p>Click inside this building near the wall you want to highlight.</p>
            <div class="tabs">
              <button @click="resetMark">Cancel</button>
              <button class="action" :disabled="!manualLabel || !mark" @click="saveMark">Save side</button>
            </div>
          </template>
          <button v-else class="action" @click="beginMark">
            <span class="material-symbols-outlined">edit_location_alt</span> Mark a unit’s side
          </button>
          <p class="coordinates">
            <span class="material-symbols-outlined">location_on</span> {{ currentPin.lat.toFixed(6) }},
            {{ currentPin.lng.toFixed(6) }}
          </p>
          <button
            v-if="isAuthenticated"
            class="action"
            @click="emit('retail', currentPin, mapped?.address || property?.address)"
          >
            <span class="material-symbols-outlined">add</span> Add retail listing here
          </button>
        </template>
        <template v-else>
          <p v-if="!nearby.length">No places nearby. Try enabling more layers in the sidebar.</p>
          <template v-else>
            <p>Nearest places and offers from visible layers. Pin locations may be approximate.</p>
            <button
              v-for="(place, i) in nearby.slice(0, 12)"
              :key="i"
              class="place"
              @click="map.easeTo({ center: [place.lng, place.lat], zoom: 17 })"
            >
              <span>{{ place.label }}</span
              ><b>{{ Math.round(place.metres) }} m</b>
            </button>
          </template>
        </template>
      </div>
    </template>
    <footer>
      <span>OpenStreetMap</span>
      <button v-if="selected" @click="clear">
        <span class="material-symbols-outlined">close</span> Clear selection
      </button>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import { LngLat, LngLatBounds, type Map as LibreMap, type MapMouseEvent } from 'maplibre-gl';
import PanelHeader from '@/components/ui/PanelHeader.vue';
import StatItem from '@/components/ui/StatItem.vue';
import { isAuthenticated } from '@/services/auth';
import { unitAt, nearestSide, lookupProperty, type Side, type Property } from '@/composables/osmProperty';
import {
  createPicker,
  footprint,
  distance,
  minimumZoom,
  type Location,
} from '@/composables/buildingPicker';

const props = defineProps<{ map: LibreMap; places: (Location & { label: string })[] }>();
const emit = defineEmits<{ close: []; retail: [Location, string?] }>();
const map = props.map;
const picker = createPicker(map);
const zoom = ref(map.getZoom());
const area = ref(false);
const selected = shallowRef<Location>();
const missed = ref(false);
const property = shallowRef<Property>();
const loading = ref(false);
const failed = ref(false);
const index = ref(-1);
const mapped = computed(() => property.value?.units[index.value]);
const facts = computed(() => {
  const p = property.value;
  return [p?.use?.replace(/_/g, ' '), p?.levels && p.levels + ' levels', p?.flats && p.flats + ' flats']
    .filter(Boolean)
    .join(' · ');
});
const editing = ref(false);
const manualLabel = ref('');
const mark = shallowRef<Location>();
const side = shallowRef<Side>();
const sideNote = ref('');
type Mark = { label: string; point: Location };
const marks = ref(new Map<string, Mark[]>());
const currentPin = computed(() => mark.value ?? mapped.value?.location ?? selected.value!);
const shapeKey = computed(() => (selected.value ? JSON.stringify(picker.selectedShape?.coordinates) : ''));
const saved = computed(() => marks.value.get(shapeKey.value) ?? []);
let request: AbortController | undefined;
let debounce: ReturnType<typeof setTimeout>;
function stopLookup() {
  clearTimeout(debounce);
  request?.abort();
  loading.value = false;
}
function loadProperty() {
  stopLookup();
  property.value = undefined;
  failed.value = false;
  const shape = picker.selectedShape,
    pin = selected.value;
  if (!shape || !pin) return;
  loading.value = true;
  const task = new AbortController();
  request = task;
  debounce = setTimeout(async () => {
    const timeout = setTimeout(() => task.abort(), 10000);
    try {
      const data = await lookupProperty(shape, pin, task.signal);
      if (task.signal.aborted || selected.value !== pin) return;
      property.value = data;
      failed.value = !!data.incomplete;
      const match = unitAt(data.units, pin);
      if (match >= 0 && !editing.value && !mark.value) {
        index.value = match;
        chooseMapped();
      }
    } catch {
      if (request === task && selected.value === pin) failed.value = true;
    } finally {
      clearTimeout(timeout);
      if (request === task) {
        loading.value = false;
        if (task.signal.aborted && selected.value === pin) failed.value = true;
      }
    }
  }, 300);
}
function chooseMapped() {
  editing.value = false;
  map.getCanvas().style.cursor = '';
  mark.value = undefined;
  side.value = undefined;
  const u = mapped.value;
  const g = picker.selectedShape;
  if (!u || !g) {
    picker.showUnit();
    return;
  }
  if (u.shape) {
    picker.showUnit(u.location, u.shape);
    return;
  }
  const wall = nearestSide(g, u.location);
  if (wall && wall.metres <= 3) {
    side.value = wall;
    sideNote.value = 'Closest wall to the mapped point';
  } else sideNote.value = '';
  picker.showUnit(u.location, side.value?.line);
}
function resetMark() {
  index.value = -1;
  manualLabel.value = '';
  chooseMapped();
}
function beginMark() {
  resetMark();
  editing.value = true;
  if (selected.value)
    map.easeTo({
      zoom: Math.max(19, map.getZoom()),
      center: [selected.value.lng, selected.value.lat],
      offset: map.getContainer().clientWidth < 768 ? [0, -110] : [-155, 0],
    });
}
function showMark(u: Mark) {
  mark.value = u.point;
  manualLabel.value = u.label;
  index.value = -1;
  side.value = nearestSide(picker.selectedShape!, u.point);
  sideNote.value = u.label ? u.label + ' · marked by you' : 'Your mark';
  picker.showUnit(u.point, side.value?.line);
}
function saveMark() {
  if (!mark.value || !manualLabel.value) return;
  const u = { label: manualLabel.value, point: mark.value };
  marks.value.set(shapeKey.value, [...saved.value.filter((m) => m.label !== u.label), u]);
  editing.value = false;
  map.getCanvas().style.cursor = '';
  showMark(u);
}
function removeMark(i: number) {
  marks.value.set(
    shapeKey.value,
    saved.value.filter((_, k) => k !== i),
  );
  resetMark();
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
  if (!picker.hasBase) return 'Building outlines unavailable.';
  if (zoom.value < minimumZoom) return 'Search for an address or zoom in to see buildings.';
  return missed.value
    ? 'No footprint at that point. Try a highlighted building.'
    : 'Tap a highlighted building to inspect it.';
});
function focus(showArea: boolean) {
  if (!selected.value) return;
  const p = currentPin.value;
  if (editing.value) resetMark();
  area.value = showArea;
  picker.area(showArea ? p : undefined);
  const center: [number, number] = [p.lng, p.lat];
  const mobile = map.getContainer().clientWidth < 768;
  const padding = mobile
    ? { top: 60, left: 16, right: 16, bottom: Math.min(340, map.getContainer().clientHeight * 0.45) }
    : { top: 60, left: 40, right: 370, bottom: 40 };
  if (showArea)
    map.fitBounds(LngLatBounds.fromLngLat(new LngLat(p.lng, p.lat), 1000), { padding, maxZoom: 16 });
  else map.easeTo({ center, zoom: 18, offset: mobile ? [0, -100] : [-155, 0] });
}
function clear() {
  stopLookup();
  selected.value = undefined;
  missed.value = false;
  area.value = false;
  picker.clear();
  if (zoom.value < minimumZoom) map.easeTo({ zoom: 17 });
}
function click(e: MapMouseEvent) {
  if (
    !editing.value &&
    selected.value &&
    !area.value &&
    picker.selectedShape &&
    property.value &&
    footprint(picker.selectedShape, e.lngLat)
  ) {
    const i = unitAt(property.value.units, e.lngLat);
    if (i >= 0) {
      index.value = i;
      chooseMapped();
      return;
    }
  }
  if (editing.value && picker.selectedShape) {
    if (footprint(picker.selectedShape, e.lngLat))
      showMark({ label: manualLabel.value, point: { lat: e.lngLat.lat, lng: e.lngLat.lng } });
    return;
  }
  if (map.getZoom() < minimumZoom) {
    if (!selected.value) map.easeTo({ center: e.lngLat, zoom: 17 });
    return;
  }
  const next = picker.select(e.point, e.lngLat);
  selected.value = next;
  resetMark();
  loadProperty();
  area.value = false;
  missed.value = !next;
  if (next) focus(false);
}
function move(e: MapMouseEvent) {
  if (editing.value) {
    map.getCanvas().style.cursor = 'crosshair';
    return;
  }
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
function escape(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close');
}
map.on('zoom', updateZoom);
map.on('mousemove', move);
map.on('mouseout', leave);
window.addEventListener('keydown', escape);
onBeforeUnmount(() => {
  stopLookup();
  window.removeEventListener('keydown', escape);
  map.off('zoom', updateZoom);
  map.off('mousemove', move);
  map.off('mouseout', leave);
  if (map.getStyle()) {
    leave();
    picker.destroy();
  }
});
defineExpose({ click });
</script>

<style scoped>
.identity,
.field,
.saved {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.identity strong,
.side strong {
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}
small,
.field,
.identity a {
  font-size: 0.75rem;
}
.field,
small {
  color: var(--color-muted-light);
}
.field input,
.field select {
  font: inherit;
  color: var(--color-text);
  background: var(--color-bg-elevated);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  padding: 9px;
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
}
.side,
.saved-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.side {
  padding: 9px;
  background: rgba(217, 119, 87, 0.09);
  color: var(--color-accent);
  border-radius: 8px;
}
.side small {
  display: block;
  overflow-wrap: anywhere;
}
.saved-row {
  justify-content: space-between;
}
.saved-row button {
  overflow-wrap: anywhere;
  padding: 4px;
}
button:disabled {
  opacity: 0.45;
  cursor: default;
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
    bottom: 76px;
    max-height: 48%;
    right: 12px;
  }
}
</style>
