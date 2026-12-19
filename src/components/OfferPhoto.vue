<script setup lang="ts">
import { computed, ref } from 'vue'
import { offerImage, type AddressOffer } from '@/api/adresLocations'

const props = defineProps<{ offer: AddressOffer; thumbnail?: boolean }>()
const src = computed(() => offerImage(props.offer))
const failed = ref('')
</script>

<template>
  <img
    v-if="src && failed !== src"
    :key="src"
    :src="src"
    :class="{ thumbnail }"
    :alt="thumbnail ? '' : [offer.property_type, offer.neighborhood || 'Sofia'].filter(Boolean).join(' · ')"
    loading="lazy"
    decoding="async"
    referrerpolicy="no-referrer"
    @error="failed = src"
  />
</template>

<style scoped>
img {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  border-radius: 9px;
  margin: 10px 0;
}
.thumbnail {
  float: left;
  width: min(27%, 92px);
  aspect-ratio: 4 / 3;
  margin: 2px 12px 4px 0;
  border-radius: 6px;
}
</style>
