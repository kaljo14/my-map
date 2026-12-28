<script setup lang="ts">
import { computed } from 'vue'
import { sofiaDate, timeOnMarket, type AddressOffer } from '@/api/adresLocations'
import { tr } from '@/language'

const props = defineProps<{
  offer: Pick<AddressOffer, 'first_seen' | 'scraped_at'>
  detail?: boolean
}>()
const duration = computed(() => timeOnMarket(props.offer))
</script>

<template>
  <small class="market-time" :title="duration.firstSeen ? tr('First to last observation, including gaps') : undefined">
    <span :class="{ tracked: duration.firstSeen }">{{ duration.label }}</span>
    <template v-if="detail && duration.firstSeen && duration.firstSeen !== offer.scraped_at">
      <span>{{ tr('The ad may be older. This includes gaps between scans and relistings.') }}</span>
      <span>{{ tr('First seen') }} · {{ sofiaDate(duration.firstSeen) }} {{ tr('Sofia') }}</span>
    </template>
  </small>
</template>

<style scoped>
.market-time, .market-time span { display: block; }
.market-time { font-variant-numeric: tabular-nums; }
.market-time .tracked { color: var(--color-text); font-weight: 600; }
.market-time span + span { margin-top: 3px; }
</style>
