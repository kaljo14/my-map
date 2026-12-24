<script setup lang="ts">
import { wording } from '@/composables/businessEvidence'
import { poiCoverage, poiCategory } from '@/composables/poiSnapshot'

defineProps<{
  name: string
  tags: string[]
  category: string
  color: string
  path: string
  url: string
}>()
</script>

<template>
  <article>
    <div>
      <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="1" y="1" width="22" height="22" rx="6" :fill="color" />
        <path transform="translate(4 4) scale(.66667)" fill="white" :d="path" />
      </svg>
      {{ poiCategory(category) }}
    </div>
    <h3>{{ name }}</h3>
    <p v-if="tags.length">{{ tags.join(' · ') }}</p>
    <p>{{ poiCoverage() }}</p>
    <p>{{ wording('Current status unverified.', 'Текущият статус не е потвърден.') }}</p>
    <a :href="url" target="_blank" rel="noopener noreferrer">{{ wording('View OSM node', 'Виж точката в OSM') }} ↗</a>
    <small>© OpenStreetMap contributors · ODbL 1.0</small>
  </article>
</template>

<style scoped>
article { width: min(226px, 62vw); color: #172033; font: 13px/1.45 system-ui, sans-serif; overflow-wrap: anywhere; }
div { display: flex; align-items: center; gap: 7px; color: #475569; }
h3 { font-weight: 700; font-size: 15px; margin: 8px 0; }
p { color: #475569; margin-top: 6px; }
a { display: block; padding: 10px 0 2px; color: #075e57; font-weight: 650; }
</style>
