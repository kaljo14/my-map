<script setup lang="ts">
import { tr } from '@/language'
withDefaults(defineProps<{
  label: string
  variant?: 'panel' | 'screen' | 'cover' | 'inline'
}>(), { variant: 'panel' })
</script>

<template>
  <component :is="variant === 'inline' ? 'span' : 'div'"
    class="map-loader" :class="'map-loader--' + variant" role="status">
    <span v-if="variant === 'inline'" class="map-loader__signal" aria-hidden="true"></span>
    <template v-else>
      <span class="map-loader__brand" aria-hidden="true">Lonctus</span>
      <div class="map-loader__atlas" aria-hidden="true">
        <span class="map-loader__streets"></span>
        <span class="map-loader__route"></span>
        <span class="map-loader__origin"></span>
        <span class="map-loader__pin"></span>
      </div>
    </template>
    <span class="map-loader__label">{{ tr(label) }}</span>
  </component>
</template>
