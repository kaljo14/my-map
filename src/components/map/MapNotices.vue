<script setup lang="ts">
import { lang } from '@/language'
import { useLayerStore } from '@/stores/layerStore'
import { alternatives, closeCards } from '@/composables/mapHits'
import { retiredNotice } from '@/composables/layerCatalog'
import { askingPrices } from '@/composables/askingPrices'
const emit = defineEmits<{ prices: [] }>()
function prices() {
  askingPrices.visible = true
  retiredNotice.value = []
  emit('prices')
  requestAnimationFrame(() =>
    document.querySelector('.prices')?.scrollIntoView({ block: 'center' }),
  )
}
const store = useLayerStore()
function census() {
  if (!store.reference.enabled.Census2021) store.reference.toggle('Census2021')
  retiredNotice.value = []
}
function select(open: () => void) {
  if (store.mapInstance) closeCards(store.mapInstance)
  open()
}
</script>
<template>
  <div class="notice-wrap">
    <div v-if="retiredNotice.length" class="notice" role="status">
      <span
        >{{
          lang === 'bg'
            ? 'Премахнати остарели слоеве'
            : 'Outdated layers removed'
        }}
        · {{ retiredNotice.length }}</span
      >
      <button v-if="retiredNotice.includes('PropertyPrices')" @click="prices">
        {{ lang === 'bg' ? 'Виж офертни цени' : 'Show asking prices' }}
      </button>
      <button
        v-if="
          ['PopulationGrid', 'SofiaPlanPopulation', 'CensusAddresses'].some(
            (k) => retiredNotice.includes(k),
          )
        "
        @click="census"
      >
        {{ lang === 'bg' ? 'Преброяване 2021' : '2021 census' }}
      </button>
      <button
        :aria-label="lang === 'bg' ? 'Затвори' : 'Dismiss'"
        @click="retiredNotice = []"
      >
        ×
      </button>
    </div>
    <div
      v-if="alternatives.length"
      class="notice choices"
      role="group"
      :aria-label="lang === 'bg' ? 'Още на това място' : 'Also here'"
    >
      <span>{{ lang === 'bg' ? 'Още тук' : 'Also here' }}</span>
      <button
        v-for="(item, i) in alternatives"
        :key="i"
        @click="select(item.open)"
      >
        {{ item.label }}
      </button>
      <button
        :aria-label="lang === 'bg' ? 'Затвори' : 'Dismiss'"
        @click="alternatives = []"
      >
        ×
      </button>
    </div>
  </div>
</template>
<style scoped>
.notice-wrap {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 20;
}
.shifted {
  left: min(400px, 38vw);
}
.notice {
  pointer-events: auto;
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  bottom: 42px;
  max-width: calc(100% - 24px);
  width: max-content;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 10px;
  background: #172033;
  color: white;
  border: 1px solid #536078;
  border-radius: 12px;
  box-shadow: 0 6px 24px #0003;
  font: 13px/1.35 system-ui;
  overflow: auto;
}
button {
  padding: 6px;
  min-height: 36px;
  border: none;
  background: #ffffff12;
  color: #ffca9b;
  border-radius: 8px;
  cursor: pointer;
  white-space: nowrap;
}
.choices {
  bottom: auto;
  top: 76px;
  max-width: min(580px, calc(100% - 90px));
}
span {
  min-width: 64px;
}
@media (max-width: 767px) {
  .notice {
    bottom: 86px;
  }
  .choices {
    top: 64px;
    bottom: auto;
  }
  button {
    min-height: 44px;
  }
}
</style>
