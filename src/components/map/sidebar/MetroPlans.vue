<script setup lang="ts">
import { computed } from 'vue'
import { useLayerStore } from '@/stores/layerStore'
import { tr, lang } from '@/language'
import ToggleRow from '@/components/ui/ToggleRow.vue'
import MetroEvidence from './MetroEvidence.vue'

const plans = useLayerStore().metroPlans
const periods = { '2027': 'By 2027', '2028': 'By 2028', undated: 'Undated', all: 'All' }
const total = computed(() => plans.selected.reduce((sum, p) => sum + p.stops.length, 0))
const detail = computed(() => plans.detail)
</script>

<template>
  <ToggleRow :label="tr('Metro plans')" variant="sidebar" :model-value="plans.visible" @toggle="plans.toggle()">
    <template #icon><span class="material-symbols-outlined">alt_route</span></template>
  </ToggleRow>

  <p v-if="plans.failed" role="alert">{{ tr('Metro plans unavailable. Toggle to retry.') }}</p>
  <div v-if="plans.visible" class="plans">
    <template v-if="plans.catalogue">
      <div class="heading" aria-live="polite">
        <strong>{{ tr('Completion targets') }}</strong>
        <span>{{ tr('Route stops') }} · {{ total }}</span>
      </div>
      <div role="group" :aria-label="tr('Completion targets')" class="periods">
        <button v-for="(label, value) in periods" :key="value" :aria-pressed="plans.period === value"
          @click="plans.period = value">{{ tr(label) }}</button>
      </div>
      <p>{{ tr('Forecasts only. Locations and routes are approximate.') }}</p>
      <div class="legend">
        <span>{{ tr('Operating') }}</span>
        <span>{{ tr('Under construction') }}</span>
        <span>{{ tr('Earlier stages') }}</span>
      </div>
      <input v-model="plans.search" type="search" maxlength="64"
        :aria-label="tr('Find a project or station')" :placeholder="tr('Find a project or station')" />
      <p v-if="!plans.selected.length">{{ tr('No project matches these filters.') }}</p>
      <details v-for="project in plans.selected" :key="project.id">
        <summary>
          <span class="project" :style="{ '--route': project.color }">
            <strong>{{ project.title[lang] }}</strong>
            <small>
              {{ plans.catalogue.completion(project)?.period[lang] ?? plans.catalogue.stages[project.stage][lang] }}
              · {{ project.stops.length }}
            </small>
          </span>
        </summary>
        <MetroEvidence :project="project" :catalogue="plans.catalogue" />
        <ol>
          <li v-for="stop in project.stops" :key="stop.id">
            <button v-if="plans.catalogue.position(stop)" :title="tr('Show on map')"
              @click="plans.focus(project, stop)">
              {{ (stop.name ?? stop.location)[lang] }}
              <span class="material-symbols-outlined" aria-hidden="true">my_location</span>
            </button>
            <span v-else>{{ (stop.name ?? stop.location)[lang] }}</span>
          </li>
        </ol>
      </details>
      <details v-if="!plans.search && ['all', 'undated'].includes(plans.period)">
        <summary>{{ tr('Long-term concepts') }}</summary>
        <div v-for="item in plans.catalogue.concepts" :key="item.name.en" class="concept">
          <strong>{{ item.name[lang] }}</strong>
          <p>{{ item.note[lang] }}</p>
          <a :href="item.source.url" target="_blank" rel="noopener noreferrer">
            {{ item.source.name[lang] }} · {{ item.source.published }} ↗
          </a>
        </div>
      </details>

      <Teleport v-if="detail" :to="detail.target">
        <div class="popup">
          <strong v-if="detail.station">
            {{ (detail.station.name ?? detail.station.location)[lang] }}
          </strong>
          <p v-if="detail.station?.name">{{ detail.station.location[lang] }}</p>
          <p>{{ tr('Forecasts only. Locations and routes are approximate.') }}</p>
          <div v-for="project in detail.projects" :key="project.id">
            <strong>{{ project.title[lang] }}</strong>
            <MetroEvidence :project="project" :catalogue="plans.catalogue" />
          </div>
        </div>
      </Teleport>
    </template>
    <p v-else role="status">{{ tr('Loading…') }}</p>
  </div>
</template>

<style scoped>
.plans {
  margin: 6px 6px 10px;
  padding: 12px;
  background: #ffffff07;
  border: 1px solid #ffffff19;
  border-radius: 12px;
  color: #dddde0;
  font-size: 13px;
}
.heading, .legend, .project, li button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 5px;
}
.heading span, .legend, .project small, .plans p { color: #c4c6ce; font-size: 12px; }
.periods {
  margin: 10px 0 6px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(63px, 1fr));
  gap: 3px;
  padding: 3px;
  background: #101216;
  border-radius: 9px;
}
button, input {
  font: inherit;
  color: inherit;
  background: transparent;
  cursor: pointer;
  border: 0;
  padding: 7px 4px;
  border-radius: 7px;
  line-height: 1.3;
}
.periods button { font-size: 12px; }
button:hover { background: #ffffff12; }
button[aria-pressed=true] { background: #ffbc98; color: #211710; font-weight: 650; }
input {
  width: 100%;
  cursor: text;
  border: 1px solid #ffffff2a;
  padding: 8px;
  margin: 8px 0;
}
input::placeholder { color: #adb0bc; }
.legend { justify-content: flex-start; column-gap: 12px; }
.legend span { display: inline-flex; gap: 5px; align-items: center; }
.legend span::before { content: ''; width: 18px; border-top: 3px solid #d6dcdf; }
.legend span:nth-child(2)::before { border-top-style: dashed; }
.legend span:nth-child(3)::before { border-top-style: dotted; }
details { border-top: 1px solid #ffffff1a; }
summary { display: flex; align-items: center; gap: 8px; min-height: 44px; cursor: pointer; }
summary::-webkit-details-marker { display: none; }
summary::after { content: '+'; color: #c4c6ce; margin-left: auto; font-size: 17px; }
details[open] summary::after { content: '−'; }
.project { flex: 1; padding-left: 9px; border-left: 3px solid var(--route); }
ol { padding-left: 20px; margin: 8px 0; }
li button { width: 100%; text-align: left; flex-wrap: nowrap; }
li span.material-symbols-outlined { color: #ffbc98; font-size: 16px; }
.concept, .popup > div { margin-block: 10px; }
a { color: #ffbc98; }
p { line-height: 1.45; margin: 6px 0 9px; font-size: 12px; }
.popup {
  --metro-link: #245c86;
  max-height: min(390px, 50vh);
  overflow-y: auto;
  padding: 4px 12px 0 4px;
  color: #252735;
  font: 14px/1.35 system-ui, sans-serif;
}
@media (max-width: 767px), (pointer: coarse) {
  .popup { max-height: min(390px, calc(100dvh - 230px)); }
  input { font-size: 16px; }
  .periods { grid-template-columns: repeat(2, 1fr); }
}
</style>
