<script setup lang="ts">
import { lang, tr } from '@/language'
import type { Project } from '@/data/metro/projects'

defineProps<{ project: Project, catalogue: typeof import('@/data/metro/projects') }>()
</script>

<template>
  <div class="evidence">
    <strong>{{ catalogue.stages[project.stage][lang] }}</strong>
    · {{ catalogue.completion(project)?.period[lang] ?? tr('No completion target') }}
    <p>{{ project.note[lang] }}</p>
    <div class="references">
      <a v-for="source in catalogue.evidence(project)" :key="source.url"
        :href="source.url" target="_blank" rel="noopener noreferrer">
        {{ source.name[lang] }} · {{ source.published }} ↗
      </a>
    </div>
    <small>{{ tr('Last reviewed') }} · {{ catalogue.reviewed }}</small>
  </div>
</template>

<style scoped>
.evidence { font-size: 12px; line-height: 1.5; }
p { margin: 4px 0; }
.references { display: flex; flex-wrap: wrap; column-gap: 12px; }
a { color: var(--metro-link, #ffbc98); text-decoration: underline; text-underline-offset: 3px; padding: 3px 0; }
small { font-size: 11px; opacity: .8; }
</style>
