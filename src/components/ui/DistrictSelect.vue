<script setup lang="ts">
import { tr } from '@/language'
import { computed, ref } from 'vue'
import { districtMatches, districtOptions } from '@/api/districts'

const selected = defineModel<string>({ required: true })
const props = defineProps<{ names: string[]; addOnly?: boolean }>()
const emit = defineEmits<{ open: [] }>()
const query = ref('')
const open = ref(false)
const options = computed(() =>
  districtOptions(props.names).filter(
    (n) => !query.value.trim() || districtMatches(n, query.value),
  ),
)
function showOptions() {
  if (!open.value) emit('open')
  open.value = true
}
function search(event: Event) {
  query.value = (event.target as HTMLInputElement).value
  showOptions()
}
function choose(name: string) {
  selected.value = name
  close()
}
function close() {
  open.value = false
  query.value = ''
}
</script>

<template>
  <div
    class="district"
    @keydown.esc="close"
    @focusout="
      !($event.currentTarget as HTMLElement).contains(
        $event.relatedTarget as Node,
      ) && close()
    "
  >
    <div class="field">
      <input
        type="search"
        :aria-label="addOnly ? tr('Add neighborhood') : tr('Neighborhood')"
        :value="open ? query : selected"
        :placeholder="tr('Neighborhood · BG / EN')"
        autocomplete="off"
        @focus="showOptions"
        @click="showOptions"
        @input="search"
        @keydown.enter.prevent="options[0] && choose(options[0])"
      />
      <button
        v-if="selected"
        type="button"
        :aria-label="tr('Clear neighborhood')"
        @click="choose('')"
      >
        ×
      </button>
    </div>
    <!-- Safari blurs the search field before a button click unless focus stays here. -->
    <div v-if="open" class="choices" @mousedown.prevent>
      <button v-if="!addOnly" type="button" @click="choose('')">{{ tr('All neighborhoods') }}</button>
      <button
        v-for="name in options"
        :key="name"
        type="button"
        :aria-pressed="selected === name"
        @click="choose(name)"
      >
        {{ name }}
      </button>
      <small v-if="!options.length">{{
        names.length ? tr('No matching neighborhood') : tr('No neighborhoods loaded')
      }}</small>
    </div>
  </div>
</template>

<style scoped>
.district {
  min-width: 0;
  position: relative;
}
.field {
  display: flex;
  gap: 4px;
}
.field input,
.district button {
  color: #eee;
  background: #151518;
  border: 1px solid #444;
  border-radius: 7px;
  padding: 8px;
  font-size: 13px;
}
.field input {
  min-width: 0;
  width: 100%;
}
.field button {
  min-width: 34px;
}
.choices {
  display: grid;
  overflow: auto;
  max-height: 190px;
  background: #19191c;
  padding: 4px;
  border-radius: 8px;
}
.choices button {
  text-align: left;
  border: none;
}
.choices button:hover,
.choices button[aria-pressed='true'] {
  color: #ffb194;
  background: #38302d;
}
@media (pointer: coarse) {
  .district button,
  .field input {
    min-height: 44px;
    font-size: 16px;
  }
}
</style>
