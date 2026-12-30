<template>
  <div v-if="!businessSelector" class="area-panel area-filter">
    <PanelHeader icon="hexagon" :title="tr('Area selected')" :close-title="tr('Clear Selection')" @close="$emit('clear')" />
    <p class="coverage">{{ wording(
      'This selection only filters the OSM POIs layer. Property listings are unchanged.',
      'Изборът филтрира само слоя „Обекти от OSM“. Обявите за имоти остават непроменени.',
    ) }}</p>
    <button v-if="!store.osmPois.showOsmPois" class="show-amenities" @click="store.toggleOsmPois()">
      {{ wording('Show local amenities', 'Покажи обектите в зоната') }}
    </button>
  </div>
  <div v-else class="area-panel">
    <PanelHeader icon="hexagon" :title="tr('Area Analysis')" :close-title="tr('Clear Selection')" @close="$emit('clear')" />

    <p class="coverage">{{ wording('Visible businesses in this area, including active filters. OSM points are separate. Saved ratings have no date.',
      'Видими обекти в зоната с текущите филтри. Точките от OSM са отделно. Оценките са без дата.') }}</p>
    <p v-if="loading.length" role="status" class="coverage">{{ tr('Loading…') }} · {{ loading.join(', ') }}</p>
    <p v-if="failed.length" role="status" class="coverage">
      {{ wording('Counts unavailable', 'Броят е неизвестен') }} · {{ failed.join(', ') }}
    </p>
    <div v-if="complete" class="summary-bar">
      <StatItem class="summary-stat" :label="tr('places in area')">{{ totalCount }}</StatItem>
      <StatItem v-if="categoriesWithData.length > 0" class="summary-stat" :label="tr('categories')">{{ categoriesWithData.length }}</StatItem>
      <StatItem v-if="overallAvgRating > 0" class="summary-stat" :label="tr('avg rating')"><span class="material-symbols-outlined" style="font-size:12px;vertical-align:middle;line-height:1">star</span> {{ overallAvgRating.toFixed(1) }}</StatItem>
    </div>

    <!-- Empty state -->
    <div v-if="complete && totalCount === 0" class="empty-state">
      <span class="material-symbols-outlined empty-icon">hexagon</span>
      <p>{{ tr('No visible places found in the selected area.') }}</p>
      <p class="empty-hint">{{ tr('Open Layers to show more places.') }}</p>
    </div>

    <!-- Category breakdown -->
    <div v-else class="panel-body">
      <CategoryCard
        v-for="cat in categoriesWithData"
        :key="cat.category"
        :category="cat"
        :total-count="totalCount"
      />
    </div>

    <!-- Footer -->
    <div class="panel-footer">
      <button class="clear-btn" @click="$emit('clear')"><span class="material-symbols-outlined" style="font-size:16px;line-height:1">close</span> {{ tr('Clear Selection') }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { businessSelector } from '@/businessSelector'
import { useLayerStore } from '@/stores/layerStore'
import { tr } from '@/language'
import { businessLabel, combinedRating, wording } from '@/composables/businessEvidence'
import { computed } from 'vue';
import type { Place } from '@/api/places';
import CategoryCard from './CategoryCard.vue';
import PanelHeader from '@/components/ui/PanelHeader.vue';
import StatItem from '@/components/ui/StatItem.vue';

interface CategoryStat {
  category: string;
  emoji: string;
  label: string;
  count: number;
  avgRating: number;
  ratedCount: number;
  error: boolean;
  loading: boolean;
  topPlaces: Place[];
}

const props = defineProps<{
  stats: CategoryStat[];
}>();

defineEmits<{
  (e: 'clear'): void;
}>();

const store = useLayerStore();
const loading = computed(() => props.stats.filter(s => s.loading).map(s => businessLabel(s.category)));
const failed = computed(() => props.stats.filter(s => s.error).map(s => businessLabel(s.category)));
const complete = computed(() => !loading.value.length && !failed.value.length);
const categoriesWithData = computed(() => props.stats.filter(s => !s.loading && !s.error && s.count > 0));
const totalCount = computed(() => categoriesWithData.value.reduce((sum, s) => sum + s.count, 0));
const overallAvgRating = computed(() => combinedRating(categoriesWithData.value));
</script>

<style scoped>
.area-panel {
  position: absolute;
  top: 16px;
  right: 16px;
  bottom: 16px;
  width: min(300px, calc(100% - 32px));
  z-index: 1500;
  background: #08090c;
  border: 1px solid rgba(245, 240, 232, 0.1);
  border-radius: 14px;
  backdrop-filter: blur(12px);
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.area-filter { height: fit-content; }
.show-amenities { color: #ffbc98; background: none; border: 0; min-height: 44px; cursor: pointer; }
.coverage { font-size: 12px; color: #d3cdc6; margin: 0; padding: 8px 12px; line-height: 1.4; }
@media (max-width: 720px) {
  .area-panel { top: auto; max-height: 45%; bottom: 60px; right: 8px; width: calc(100% - 16px); }
  .area-panel .panel-footer { display: none; }
}

.summary-bar {
  display: flex;
  gap: 0;
  border-bottom: 1px solid rgba(245, 240, 232, 0.07);
  flex-shrink: 0;
}

.summary-bar {
  --stat-value-size: 1rem;
  --stat-value-color: #d97757;
  --stat-label-size: 0.62rem;
  --stat-label-color: #b6aaa1;
  --stat-label-transform: uppercase;
  --stat-label-spacing: 0.5px;
  --stat-label-gap: 3px;
}

.summary-stat {
  flex: 1;
  padding: 10px 6px;
  border-right: 1px solid rgba(245, 240, 232, 0.06);
}

.summary-stat:last-child {
  border-right: none;
}

/* Empty state */
.empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px 24px;
  gap: 8px;
  text-align: center;
}

.empty-icon {
  font-size: 2rem;
  color: #b6aaa1;
  margin-bottom: 4px;
}

.empty-state p {
  font-size: 0.8rem;
  color: #c4b8ae;
  margin: 0;
  line-height: 1.4;
}

.empty-hint {
  color: #b6aaa1 !important;
  font-size: 0.72rem !important;
}

/* Body */
.panel-body {
  flex: 1;
  overflow-y: auto;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.panel-body::-webkit-scrollbar { width: 4px; }
.panel-body::-webkit-scrollbar-track { background: transparent; }
.panel-body::-webkit-scrollbar-thumb {
  background: rgba(245, 240, 232, 0.12);
  border-radius: 2px;
}

/* Footer */
.panel-footer {
  padding: 10px;
  border-top: 1px solid rgba(245, 240, 232, 0.07);
  flex-shrink: 0;
}

.clear-btn {
  width: 100%;
  padding: 8px;
  border-radius: 9px;
  border: 1px solid rgba(239, 68, 68, 0.3);
  background: rgba(239, 68, 68, 0.08);
  color: #f87171;
  font-size: 0.78rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.clear-btn:hover {
  background: rgba(239, 68, 68, 0.16);
  border-color: rgba(239, 68, 68, 0.5);
}
</style>
