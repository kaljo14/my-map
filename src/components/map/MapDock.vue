<template>
  <div class="dock" :class="{ open, full }" @keydown.esc.stop="close">
    <div v-if="open && mobile" class="sheet-header">
      <button class="handle" :aria-label="$t(full ? 'workspace.reduce' : 'workspace.expand')"
        @pointerdown="startDrag" @pointerup="finishDrag" @pointercancel="dragStart = null"
        @click="toggleHeight">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="full ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6'" /></svg>
      </button>
      <button :aria-label="$t('common.close')" @click="close">×</button>
    </div>
    <nav ref="navigation" :aria-label="$t('workspace.navigation')">
      <button v-for="name in tabs" :key="name" :aria-expanded="open && tab === name"
        aria-controls="map-panel" @click="select(name)">
        <svg v-if="mobile" viewBox="0 0 24 24" aria-hidden="true"><path :d="icons[name]" /></svg>
        {{ $t('workspace.' + name) }}
      </button>
      <button v-if="open && !mobile" :aria-label="$t('common.close')" @click="close">×</button>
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
const tab = defineModel<Tab>('tab', { default: 'listings' })
const navigation = ref<HTMLElement>()
const full = ref(false)

defineExpose({
  showListings() {
    tab.value = 'listings'
    full.value = false
    open.value = true
  },
})

const icons = {
  listings: 'M3 21V5l11-2v18M14 9h7v12H3M7 9h3M7 13h3M7 17h3M17 13h1M17 17h1',
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  tools: 'M3 7h3m4 0h11M3 17h11m4 0h3M6 4h4v6H6zM14 14h4v6h-4z',
}

let dragStart: number | null = null
let swiped = false
function startDrag(event: PointerEvent) {
  if (!event.isPrimary) return
  const handle = event.currentTarget as HTMLElement
  handle.setPointerCapture(event.pointerId)
  dragStart = event.clientY
  swiped = false
}

function finishDrag(event: PointerEvent) {
  if (dragStart === null || !event.isPrimary) return
  const distance = event.clientY - dragStart
  dragStart = null
  swiped = Math.abs(distance) >= 30
  if (!swiped) return
  if (distance > 0 && !full.value) close()
  else full.value = distance < 0
}

function toggleHeight(event: MouseEvent) {
  if (!swiped || !event.detail) full.value = !full.value
}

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
    border-radius: 20px;
    box-shadow: 0 6px 24px #0004;
    -webkit-tap-highlight-color: transparent;
  }
  .open { height: 58%; max-height: calc(100% - 66px - max(8px, env(safe-area-inset-bottom))); }
  nav { order: 1; flex: none; gap: 4px; background: #17191f; }
  .open nav { border-top: 1px solid #ffffff18; }
  nav button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    line-height: 1.2;
    border-radius: 14px;
  }
  svg { width: 21px; height: 21px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .sheet-header { display: flex; padding: 0 5px; flex: none; border-bottom: 1px solid #ffffff10; }
  .sheet-header button:last-child { flex: 0 0 44px; font-size: 24px; }
  .handle { touch-action: none; display: grid; align-items: center; grid-template-columns: 44px 1fr; }
  .handle::after { content: ''; width: 44px; height: 5px; background: #757780; border-radius: 5px; justify-self: center; }
  .handle svg { justify-self: center; }
  button:focus-visible { outline: 2px solid #ffbc98; outline-offset: -2px; }
  @media (max-height: 480px) { .open { height: 68%; } }
  .full { height: 100%; }
  #map-panel { flex: 1; }
  button { padding: 0 2px; min-height: 44px; font-size: 12px; }

}
</style>
