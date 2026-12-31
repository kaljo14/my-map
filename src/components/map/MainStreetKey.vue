<script setup lang="ts">
import { lang } from '@/language'
import { mainStreetColor } from '@/composables/streetFootfall'

defineProps<{ compact?: boolean }>()
</script>

<template>
  <span class="main-street-key">
    {{
      lang === 'bg'
        ? compact
          ? 'Главна улица'
          : 'Главна улица в района'
        : compact
          ? 'Main street'
          : 'Local main street'
    }}
  </span>
</template>

<style scoped>
.main-street-key {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  white-space: nowrap;
}
.main-street-key::before {
  content: '';
  width: 22px;
  height: 9px;
  box-sizing: border-box;
  border: 2px solid v-bind(mainStreetColor);
  border-radius: 6px;
  box-shadow: 0 0 0 1px #ffffff94;
  background: linear-gradient(90deg, #009980 50%, #ed8b16 50%);
}
</style>
