<template>
  <div class="layer-browser">
    <input v-model="query" type="search" :placeholder="$t('workspace.find')" :aria-label="$t('workspace.find')" />
    <div v-if="!term && active.length" class="summary">
      {{ $t('workspace.active') }} ({{ active.length }})
      <button @click="clear">{{ $t('workspace.clear') }}</button>
    </div>
    <div v-if="!term" class="chips">
      <button v-for="item in active" :key="item.group + item.label" :disabled="item.disabled"
        :title="item.group" :aria-label="item.group + ', ' + item.label + ' ×'" @click="item.toggle()">{{ tr(item.label) }} ×</button>
    </div>
    <div v-else class="matches">
      <p v-if="!matches.length">{{ $t('workspace.empty') }}</p>
      <button v-for="item in matches" :key="item.group + item.label" :disabled="item.disabled"
        :aria-pressed="item.active" @click="item.toggle()">
        <span>{{ tr(item.label) }}<small>{{ item.group }}</small></span>
        {{ item.active ? '✓' : '+' }}
      </button>
    </div>
  </div>
  <div v-show="!term"><slot /></div>
</template>

<script setup lang="ts">
import { tr } from '@/language'
import { businessLabel } from '@/composables/businessEvidence'
import { details } from '@/composables/intelligence'
import { computed, provide, ref, shallowReactive } from 'vue'
import { useI18n } from 'vue-i18n'
import { layerIndex, type LayerEntry } from './layerIndex'

const props = defineProps<{ places: { category: string; labelKey: string; visible: boolean }[] }>()
const emit = defineEmits<{ toggle: [category: string] }>()
const { t } = useI18n()
const rows = shallowReactive(new Set<LayerEntry>())
provide(layerIndex, rows)
const query = ref('')
const term = computed(() => query.value.trim().toLocaleLowerCase())
const entries = computed<LayerEntry[]>(() => [
  ...props.places.map(place => ({
    label: businessLabel(place.category),
    group: t('analysis.settings.title'),
    active: place.visible,
    toggle: () => emit('toggle', place.category),
  })),
  ...rows,
])
const footfallSearch = [
  ...details.StreetFootfall.title,
  'streets', 'street traffic', 'foot traffic', 'footfall',
  'улица', 'пешеходен трафик', 'пешеходци',
].join(' ').toLocaleLowerCase()
const matches = computed(() => entries.value.filter(item =>
  (item.label + ' ' + item.group).toLocaleLowerCase().includes(term.value) ||
  (details.StreetFootfall.title.includes(item.label) && footfallSearch.includes(term.value))))
const active = computed(() => entries.value.filter(item => item.active))
function clear() {
  for (const item of active.value) {
    if (!item.disabled && item.active) item.toggle()
  }
}
</script>

<style scoped>
.layer-browser { padding: 12px 14px; }
input, button { border: 1px solid #ffffff20; background: #ffffff08; color: #ecebee; font-size: 14px; border-radius: 9px; }
input { width: 100%; padding: 10px 12px; }
button { cursor: pointer; padding: 6px 10px; }
button:hover { background: #ffffff15; }
.summary, .matches button { display: flex; align-items: center; justify-content: space-between; margin-top: 8px; }
.summary { font-size: 13px; color: #ccc; }
.summary button { border: 0; background: transparent; color: #ffbc98; }
.chips { display: flex; flex-wrap: wrap; gap: 5px; }
.chips button { font-size: 12px; border-radius: 18px; }
.matches button { width: 100%; text-align: left; }
.matches button[aria-pressed=true] { color: #ffbc98; }
small { display: block; color: #bbb; }
@media (pointer: coarse), (max-width: 767px) {
  input, button { min-height: 44px; }
  input { font-size: 16px; }
}
</style>
