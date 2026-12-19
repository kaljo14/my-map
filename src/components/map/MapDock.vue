<template>
  <div class="dock" :class="{ open, full }" @keydown.esc.stop="close">
    <nav ref="navigation" :aria-label="$t('workspace.navigation')">
      <button v-for="name in tabs" :key="name" :aria-expanded="open && tab === name"
        aria-controls="map-panel" @click="select(name)">
        {{ $t('workspace.' + name) }}
      </button>
      <button v-if="open && mobile" :aria-label="$t(full ? 'workspace.reduce' : 'workspace.expand')"
        @click="full = !full">{{ full ? '↓' : '↑' }}</button>
      <button v-if="open" :aria-label="$t('common.close')" @click="close">×</button>
    </nav>
    <div v-show="open" id="map-panel">
      <slot :tab="tab" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'

defineProps<{ mobile: boolean }>()
const open = defineModel<boolean>({ required: true })
const tabs = ['listings', 'layers', 'tools'] as const
type Tab = typeof tabs[number]
const tab = ref<Tab>('listings')
const navigation = ref<HTMLElement>()
const full = ref(false)

defineExpose({
  showListings() {
    tab.value = 'listings'
    full.value = false
    open.value = true
  },
})

function close() {
  navigation.value?.querySelector<HTMLButtonElement>('[aria-expanded=true]')?.focus()
  open.value = false
}

function select(name: Tab) {
  open.value = !open.value || tab.value !== name
  tab.value = name
}

watch(open, value => {
  if (!value) full.value = false
})
</script>

<style scoped>
.dock {
  position: absolute;
  z-index: 2000;
  top: 16px;
  left: 16px;
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  background: #111318;
  color: #f5f0e8;
  border: 1px solid #ffffff20;
  box-shadow: 0 4px 18px #0003;
  overflow: hidden;
}
.open { width: 376px; max-height: calc(100% - 32px); }
nav { display: flex; padding: 5px; gap: 2px; }
button {
  background: transparent;
  color: #dedde0;
  font: inherit;
  font-size: 14px;
  font-weight: 550;
  padding: 0 15px;
  min-height: 36px;
  border: none;
  border-radius: 9px;
  cursor: pointer;
  flex: 1;
}
button:nth-child(n+4) { font-size: 21px; flex: 0 0 44px; padding: 0; }
button:hover { background: #ffffff10; }
button[aria-expanded=true] { color: #ffbc98; background: #d9775725; }
#map-panel { min-height: 0; display: flex; overflow: hidden; }
@media (max-width: 767px), (pointer: coarse) {
  .dock {
    top: auto;
    bottom: max(8px, env(safe-area-inset-bottom));
    left: 50%;
    transform: translateX(-50%);
    width: min(440px, 100% - 16px);
  }
  .open { height: 54%; max-height: calc(100% - 78px); }
  .full { height: 100%; }
  #map-panel { flex: 1; }
  button { padding: 0 2px; min-height: 44px; font-size: 13px; }
  @media (max-width: 350px) { button { font-size: 12px; } }
}
</style>
