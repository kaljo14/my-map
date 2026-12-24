<script setup lang="ts" generic="T extends string | number | boolean">
import { tr } from '@/language'
import { computed, onMounted, ref, shallowRef, useId } from 'vue'
import {
  SelectContent, SelectItem, SelectItemIndicator, SelectItemText, SelectPortal,
  SelectRoot, SelectTrigger, SelectViewport,
} from 'reka-ui'

defineOptions({ inheritAttrs: false })
const props = defineProps<{
  modelValue?: T
  options: readonly { value: NoInfer<T>; label: string }[]
  placeholder?: string
  disabled?: boolean
  required?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: T]; change: [value: T]; open: [] }>()
const root = ref<HTMLElement>()
const target = shallowRef<HTMLElement | string>('body')
const id = useId()
// Keep menus inside modal dialogs, but outside scrollable cards and map overlays.
onMounted(() => { target.value = root.value?.closest('dialog') ?? 'body' })

// Reka reserves the empty string for clearing. Use a typed key so false, 0
// and the empty "All" option remain distinct and round-trip unchanged.
const items = computed(() => props.options.map(option => ({
  ...option, label: tr(option.label), id: typeof option.value + ':' + option.value,
})))
const selected = computed(() => items.value.find(item => item.value === props.modelValue))
function choose(key: unknown) {
  const item = items.value.find(option => option.id === key)
  if (!item || item.value === props.modelValue) return
  emit('update:modelValue', item.value)
  emit('change', item.value)
}
</script>

<template>
  <span ref="root" class="app-select">
    <SelectRoot :model-value="selected?.id ?? null" :disabled="disabled" :required="required"
      :name="required ? id : undefined" @update:model-value="choose" @update:open="open => open && emit('open')">
      <SelectTrigger v-bind="$attrs" class="select-trigger" :title="selected?.label">
        <span class="select-value">{{ selected?.label ?? placeholder ?? modelValue }}</span>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="m4 6 4 4 4-4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </SelectTrigger>
      <SelectPortal :to="target">
        <SelectContent class="app-select-menu" position="popper" align="start" :side-offset="6" :collision-padding="10">
          <SelectViewport class="app-select-list">
            <SelectItem v-for="item in items" :key="item.id" class="select-option"
              :value="item.id" :text-value="item.label">
              <SelectItemText>{{ item.label }}</SelectItemText>
              <SelectItemIndicator class="check">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="m3 8 3 3 7-7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </SelectItemIndicator>
            </SelectItem>
          </SelectViewport>
        </SelectContent>
      </SelectPortal>
    </SelectRoot>
  </span>
</template>

<style scoped>
.app-select {
  display: inline-flex;
  min-width: 0;
  max-width: 100%;
  vertical-align: middle;
}
.app-select .select-trigger {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 38px;
  padding: 8px 11px 8px 13px;
  border: 1px solid #49413a;
  border-radius: 9px;
  color: var(--color-text);
  background: #1d1b19;
  font: 550 13px/1.45 system-ui, sans-serif;
  text-align: left;
  text-transform: none;
  transition: background-color .15s, border-color .15s;
}
.select-value { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.select-trigger svg { flex: none; color: #c9bdb3; transition: transform .15s; }
.app-select .select-trigger:is(:hover:not(:disabled), [data-state="open"]) {
  border-color: var(--color-accent);
  background: #28221e;
}
.select-trigger[data-state="open"] svg { transform: rotate(180deg); color: #ffb396; }
.select-trigger:focus-visible { outline: 2px solid #ffb396; outline-offset: 3px; }
.select-trigger:disabled { opacity: .5; cursor: not-allowed; }
:global(.app-select-menu) {
  z-index: 10000;
  box-sizing: border-box;
  min-width: min(max(172px, var(--reka-select-trigger-width)), 100vw - 20px);
  max-width: min(max(340px, var(--reka-select-trigger-width)), 100vw - 20px);
  background: #211e1b;
  color: #f5f0e8;
  border: 1px solid #50453d;
  border-radius: 12px;
  box-shadow: 0 12px 36px #0006, 0 2px 6px #0003;
  overflow: hidden;
  transform-origin: var(--reka-select-content-transform-origin);
}
:global(.app-select-list) {
  box-sizing: border-box;
  max-height: min(340px, var(--reka-select-content-available-height) - 2px);
  padding: 5px;
  overscroll-behavior: contain;
}
.select-option {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 36px;
  box-sizing: border-box;
  padding: 8px 34px 8px 11px;
  border-radius: 7px;
  cursor: pointer;
  user-select: none;
  outline: none;
  font: 500 13px/1.4 system-ui, sans-serif;
  overflow-wrap: anywhere;
}
.select-option[data-state="checked"] { color: #ffb699; background: #d977571c; }
.select-option[data-highlighted] { background: #40342c; }
.check { position: absolute; right: 10px; display: flex; color: #ffab8b; }
@media (pointer: coarse) {
  .app-select .select-trigger, .select-option { min-height: 44px; font-size: 15px; }
}
@media (prefers-reduced-motion: no-preference) {
  :global(.app-select-menu[data-state="open"]) { animation: reveal .12s ease-out; }
  @keyframes reveal { from { opacity: 0; transform: scale(.98); } }
}
</style>
