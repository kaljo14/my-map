<script setup lang="ts">
import { computed } from 'vue'
import TimeOnMarket from '@/components/TimeOnMarket.vue'
import { tr } from '@/language'
import { sofiaDate, type AddressOffer } from '@/api/adresLocations'
import type { MarketPage } from '@/api/monitor'
import { offerLocation, offerObservation, offerTerms } from './offerEvidence'

const props = defineProps<{
  offer: AddressOffer
  sale: boolean
  market: Pick<MarketPage, 'clocks' | 'scan_status'>
  oblast?: boolean
  now: number
  detail?: boolean
}>()
const observation = computed(() => offerObservation(props.offer, props.market, props.sale, props.now, props.oblast))
</script>

<template>
  <span class="evidence">
    <small>{{ offerTerms(offer, sale) }}</small>
    <small>{{ offerLocation(offer, oblast) }}<template v-if="offer.lifecycle"> · {{ tr(offer.lifecycle) }}</template></small>
    <TimeOnMarket :offer="offer" :detail="detail" />
    <small>{{ tr('Last seen') }} · {{ observation.lastSeen ?? '—' }}{{ observation.lastSeen ? ' ' + tr('Sofia') : '' }}</small>
    <small v-if="observation.missing || observation.warning" class="bad">
      {{ [observation.missing && tr('Missing from latest scan') + ' × ' + offer.missing_count, observation.warning].filter(Boolean).join(' · ') }}
    </small>
    <small v-if="detail && observation.clock">{{ tr('Last successful portal scan') }} · {{ sofiaDate(observation.clock) }} {{ tr('Sofia') }}</small>
  </span>
</template>

<style scoped>
.evidence, .evidence small { display: block; }
.evidence small { margin-top: 3px; }
.evidence .bad { color: #efb875; }
</style>
