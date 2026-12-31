<script setup lang="ts">
import { isStandaloneApp } from '@/pwa'

const installed = isStandaloneApp()
</script>

<template>
  <img :src="installed ? '/icons/lonctus-roof.svg' : '/log.png'" :class="{ installed }" alt="" />
</template>

<style scoped>
img.installed {
  border-radius: 22%;
  filter: none;
}
</style>
