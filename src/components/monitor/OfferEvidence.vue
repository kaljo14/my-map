<script setup lang="ts">
import { computed } from 'vue'
import TimeOnMarket from '@/components/TimeOnMarket.vue'
import { tr } from '@/language'
import { sofiaDate, type AddressOffer } from '@/api/adresLocations'
import type { MarketPage } from '@/api/monitor'
import { commercialNotes, offerLocation, offerObservation, offerTerms } from './offerEvidence'

const props = defineProps<{
  offer: AddressOffer
  sale: boolean
  market: Pick<MarketPage, 'clocks' | 'scan_status'>
  oblast?: boolean
  now: number
  detail?: boolean
}>()
const observation = computed(() => offerObservation(props.offer, props.market, props.sale, props.now, props.oblast))
const review = computed(() => props.detail && !props.oblast ? commercialNotes(props.offer, props.now) : undefined)
</script>

<template>
  <span class="evidence">
    <small><strong v-if="review?.notes?.length">{{ tr('Saved terms') }} · </strong>{{ offerTerms(offer, sale) }}</small>
    <small>{{ offerLocation(offer, oblast) }}<template v-if="offer.lifecycle"> · {{ tr(offer.lifecycle) }}</template></small>
    <TimeOnMarket :offer="offer" :detail="detail" />
    <small>{{ tr('Last seen') }} · {{ observation.lastSeen ?? '—' }}{{ observation.lastSeen ? ' ' + tr('Sofia') : '' }}</small>
    <small v-if="observation.missing || observation.warning" class="bad">
      {{ [observation.missing && tr('Missing from latest scan') + ' × ' + offer.missing_count, observation.warning].filter(Boolean).join(' · ') }}
    </small>
    <small v-if="detail && observation.clock">{{ tr('Last successful portal scan') }} · {{ sofiaDate(observation.clock) }} {{ tr('Sofia') }}</small>
    <span v-if="review?.notes?.length || review?.direct" class="review">
      <small><strong>{{ tr('Imot.bg detail') }}</strong> · {{ review.checked }} {{ tr('Sofia') }}</small>
      <small v-for="note in review.notes" :key="note">{{ note }}</small>
      <small v-if="review.notes?.length" class="bad">{{ tr('Confirm with the advertiser. Saved terms stay unchanged.') }}</small>
    </span>
    <small v-if="review?.direct" class="review">
      {{ tr('Street named in the Imot.bg ad') }} · <strong>{{ review.direct }}</strong>
      <small>{{ tr('Unverified street name. Ask for the exact entrance.') }}</small>
    </small>
    <small v-else-if="review?.street" class="review">
      {{ tr('Street clue from Imot.bg link') }} · <b>{{ review.street.kind }}. {{ review.street.name }}</b>
      <small>{{ tr('Unverified street name. Ask for the exact entrance.') }}</small>
    </small>
  </span>
</template>

<style scoped>
.evidence, .evidence small { display: block; }
.evidence small { margin-top: 3px; }
.evidence .bad { color: #efb875; }
.evidence .review {
  display: block;
  margin-top: 8px;
  padding-left: 9px;
  border-left: 2px solid currentColor;
  overflow-wrap: anywhere;
}
.evidence .review, .evidence .review small { font-size: 12px; line-height: 1.45; }
.review b { text-transform: capitalize; }
</style>
