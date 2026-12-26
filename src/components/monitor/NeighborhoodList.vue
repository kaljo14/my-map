<script setup lang="ts">
import { computed, ref } from 'vue'
import { districtMatches } from '@/api/districts'
import type { MarketPage } from '@/api/monitor'
import { regionalLocale, tr } from '@/language'

const props = defineProps<{ areas: NonNullable<MarketPage['areas']> }>()
defineEmits<{ choose: [name: string] }>()
const search = ref('')
const matches = computed(() => search.value.trim()
  ? props.areas.filter(area => districtMatches(area.neighborhood, search.value))
  : props.areas)
</script>
<template>
  <div class="neighborhood-list">
    <h2>{{ tr('Neighborhood totals') }}</h2>
    <p>{{ tr('Select a neighborhood for all its offers, including those without pins.') }}</p>
    <input v-if="areas.length" v-model="search" type="search" :aria-label="tr('Search neighborhoods')"
      :placeholder="tr('Search neighborhoods')" />
    <button v-for="area in matches" :key="area.neighborhood" @click="$emit('choose', area.neighborhood)">
      {{ area.neighborhood }}
      <b>{{ area.count.toLocaleString(regionalLocale) }}</b>
    </button>
    <p v-if="!matches.length" role="status">
      {{ areas.length ? tr('No matching neighborhood') : tr('No neighborhood data for these filters.') }}
    </p>
  </div>
</template>
<style scoped>
.neighborhood-list p { margin-block: 5px 12px; }
.neighborhood-list input {
  position: sticky;
  top: 0;
  width: 100%;
  margin-bottom: 8px;
}
.neighborhood-list button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  text-align: left;
  width: 100%;
  min-height: 44px;
  padding: 8px;
  gap: 12px;
  border: none;
  border-top: 1px solid var(--line);
  border-radius: 0;
}
.neighborhood-list button:is(:hover, :focus-visible) { background: var(--hover); }
.neighborhood-list b { color: var(--accent); font-variant-numeric: tabular-nums; }
</style>
