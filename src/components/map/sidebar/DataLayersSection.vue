<template>
  <SidebarSection :title="$t('analysis.settings.title')" :default-open="false" icon="storefront">
    <div class="layer-cards">
      <button
        v-for="pt in placeTypes"
        :key="pt.category"
        :aria-pressed="pt.visible"
        :class="['layer-card', { active: pt.visible }]"
        @click="$emit('togglePlaceType', pt.category)"
      >
        <span class="material-symbols-outlined layer-card-emoji">{{ pt.emoji }}</span>
        <span class="layer-card-label">{{ businessLabel(pt.category) }}
          <span v-if="pt.visible" class="category-rating">
            <template v-if="pt.loading">{{ tr('Loading…') }}</template>
            <template v-else-if="pt.error">{{ tr('Failed') }}</template>
            <template v-else>{{ pt.count }} {{ wording('mapped', 'на картата') }}</template>
          </span>
        </span>
      </button>
    </div>

    <p v-if="placeTypes.some(pt => pt.visible)" class="record-note">
      {{ wording('Records marked operational. Open a pin to check its date. Coverage may be incomplete.',
        'Записи с отбелязан работещ обект. Отворете точка за датата. Покритието може да е непълно.') }}
    </p>
    <button v-for="pt in placeTypes.filter(pt => pt.visible && pt.error)" :key="pt.category" type="button"
      class="tag-btn" @click="pt.retry?.()">{{ tr('Retry') }} · {{ businessLabel(pt.category) }}</button>
    <div v-if="isGroceryVisible" class="filter-group grocery-chain-filter">
      <label>{{ $t('analysis.filters.groceryChain') }}</label>
      <div class="tag-buttons">
        <button
          v-for="tag in groceryTags"
          :key="tag.value"
          type="button"
          :aria-pressed="active(tag.value)"
          :class="['tag-btn', { active: active(tag.value) }]"
          @click="$emit('toggleGroceryTagFilter', tag.value)"
        >
          {{ tag.label }}
        </button>
      </div>
      <p v-if="groceryTagFilters.length" class="record-note">
        {{ wording('Only the selected brands are shown. Independent stores are hidden.',
          'Виждате само избраните вериги. Независимите магазини са скрити.') }}
      </p>
    </div>
    <div v-if="sport?.visible && sport.setSport" class="filter-group">
      <label>{{ wording('Source classification', 'Категория в източника') }}</label>
      <div class="tag-buttons">
        <button v-for="choice in sports" type="button" class="tag-btn" :key="choice.value"
          :class="{ active: (sport.selectedTagFilters?.[0] ?? '') === choice.value }"
          :aria-pressed="(sport.selectedTagFilters?.[0] ?? '') === choice.value"
          @click="sport.setSport(choice.value)">{{ choice.label }}</button>
      </div>
    </div>
    <div class="toggle-row-group">
      <ToggleRow skip-index variant="sidebar" :label="$t('analysis.settings.enableClustering')" :model-value="enableClustering" @toggle="$emit('toggleClustering')">
        <template #icon>
          <span class="material-symbols-outlined">bubble_chart</span>
        </template>
      </ToggleRow>
    </div>
  </SidebarSection>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { tr } from '@/language';
import { businessLabel, groceryChains, wording } from '@/composables/businessEvidence';
import SidebarSection from '../SidebarSection.vue';
import ToggleRow from '../../ui/ToggleRow.vue';

const props = defineProps<{
  placeTypes: Array<{
    category: string; emoji: string; visible: boolean;
    loading?: boolean; error?: boolean; retry?: () => Promise<void>; count?: number;
    selectedTagFilters?: string[]; setSport?: (group: string) => void;
  }>;
  enableClustering: boolean;
  groceryTagFilters: string[];
}>();

defineEmits<{
  (e: 'togglePlaceType', category: string): void;
  (e: 'toggleClustering'): void;
  (e: 'toggleGroceryTagFilter', tag: string): void;
}>();

const isGroceryVisible = computed(() =>
  props.placeTypes.some(pt => pt.category === 'grocery store' && pt.visible)
);

function active(key: string) {
  return key === 'all' ? !props.groceryTagFilters.length : props.groceryTagFilters.includes(key);
}
const groceryTags = computed(() => [
  { value: 'all', label: wording('All groceries', 'Всички магазини') },
  { value: 'big-chains', label: wording('Listed chains', 'Само веригите') },
  ...Object.entries(groceryChains).map(([value, label]) => ({ value, label })),
]);
const sport = computed(() => props.placeTypes.find(pt => pt.category === 'gym'));
const sports = computed(() => [
  { value: '', label: wording('All', 'Всички') },
  { value: 'fitness', label: wording('Gym tag', 'Фитнес') },
  { value: 'other', label: wording('Other / unknown', 'Други / без данни') },
]);
</script>

<style scoped>
.layer-cards {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px;
  margin-bottom: 8px;
}

.layer-card {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 7px;
  padding: 12px 9px;
  min-height: 54px;
  text-align: left;
  border-radius: 10px;
  border: 1px solid rgba(245, 240, 232, 0.06);
  background: rgba(245, 240, 232, 0.04);
  color: #d3cfc9;
  cursor: pointer;
  transition: all 0.18s ease;
  position: relative;
  overflow: hidden;
}

.layer-card:hover {
  border-color: rgba(245, 240, 232, 0.12);
  background: rgba(245, 240, 232, 0.07);
  color: #a89e94;
}

.layer-card.active {
  border-color: rgba(217, 119, 87, 0.45);
  background: rgba(217, 119, 87, 0.1);
  color: #f5f0e8;
}

.layer-card:active {
  transform: scale(0.98);
}

.layer-card-emoji {
  font-size: 20px;
  line-height: 1;
  flex-shrink: 0;
  color: #bdb7ae;
  transition: color 0.18s;
}

.layer-card.active .layer-card-emoji {
  color: #ffa382;
}

.layer-card-label {
  font-size: 0.8rem;
  font-weight: 500;
  line-height: 1.2;
  color: inherit;
}

.category-rating {
  display: block;
  margin-top: 4px;
  color: #ffbf91;
  font-size: 0.72rem;
}

.toggle-row-group {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.filter-group {
  margin-bottom: 16px;
}

.filter-group label {
  display: block;
  margin-bottom: 10px;
  font-size: 0.875rem;
  color: #c4b8ae;
  font-weight: 500;
}

.grocery-chain-filter {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid rgba(245, 240, 232, 0.07);
}

.tag-buttons {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.tag-btn {
  min-height: 44px;
  padding: 10px 2px;
  border-radius: 20px;
  border: 1px solid rgba(245, 240, 232, 0.12);
  background: rgba(245, 240, 232, 0.05);
  color: #bdb7ae;
  font-size: 0.8rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.record-note { color: #c6c0b9; font-size: 12px; line-height: 1.5; margin: 8px 0; }

.tag-btn:hover {
  border-color: rgba(217, 119, 87, 0.35);
  color: #c4b8ae;
}

.tag-btn.active {
  background: rgba(217, 119, 87, 0.2);
  border-color: rgba(217, 119, 87, 0.6);
  color: #ffa382;
}
</style>
