<script setup lang="ts">
import { tr } from '@/language'
import MapLoader from '@/components/ui/MapLoader.vue'
import OfferPhoto from '@/components/OfferPhoto.vue'
import SaleInspection from '@/components/map/SaleInspection.vue'
import ComparableOffers from '@/components/ComparableOffers.vue'
import ListingHistory from '@/components/ListingHistory.vue'
import PriceEvent from '@/components/PriceEvent.vue'
import { useOfferHistories } from '@/composables/useOfferHistories'
import { computed, onMounted, onUnmounted, ref, toRef, watch } from 'vue'
import {
  addressLink,
  areaLabel,
  category,
  locationLabel,
  mapOffer,
  portalName,
  rentLabel,
  sofiaDate,
  type AddressOffer,
} from '@/api/adresLocations'
import { key, changes, eventType, labels, type Event } from '@/api/monitor'
const props = defineProps<{
  inline?: boolean
  detailsLoading?: boolean
  offer: AddressOffer
  events: Event[]
  selectedEvent?: Event
  sale: boolean
  starred: boolean
  similar: AddressOffer[]
}>()
const { offerHistories, historyLoading, historyError, loadHistory, clearHistory } = useOfferHistories(toRef(props, 'sale'))
watch([() => props.sale, () => props.offer.scraped_at], clearHistory)
onUnmounted(clearHistory)
const reviewedLocation = computed(() => {
  if (!mapOffer(props.offer)) return
  switch (props.offer.geo_source) {
    case 'cadastre-id-v1':
    case 'street-number-v1': return tr('Reviewed building location')
    case 'reviewed-group-v1': return tr('Reviewed matching listing · approximate pin')
    case 'property-point-v1': return tr('Reviewed property page · approximate pin')
  }
})
const note = defineModel<string>()
defineEmits<{ close: []; star: []; locate: []; select: [o: AddressOffer] }>()
const box = ref<HTMLDialogElement>()
onMounted(() => {
  if (!props.inline) box.value?.showModal()
})
</script>
<template>
  <component :is="inline ? 'div' : 'dialog'" ref="box" :class="{ inline }"
    @keydown.esc="inline && $emit('close')" @cancel.prevent="$emit('close')" @click.self="$emit('close')" :aria-label="tr('Offer details')">
    <article>
      <button style="float: right" @click="$emit('close')">{{ inline ? tr('← Offers') : tr('Close ×') }}</button>
      <small>{{ portalName(offer.source) }}</small>
      <h2>{{ tr(category(offer)) }} · {{ offer.neighborhood || tr('Sofia') }}</h2>
      <PriceEvent v-if="selectedEvent" :event="selectedEvent" :sale="sale" />
      <OfferPhoto :offer="offer" :sale="sale" />
      <p>{{ rentLabel(offer, sale) }} · {{ areaLabel(offer) || tr('Area unknown') }} · {{ tr(offer.lifecycle ?? '') }}</p>
      <p v-if="offer.missing_count && offer.lifecycle === 'active'">{{ tr('Missing from latest scan') }}</p>
      <p>
        {{ reviewedLocation ?? (offer.resolution ? locationLabel(offer.resolution) : mapOffer(offer) ? tr('Portal pin') : tr('No pin')) }}
      </p>
      <p v-if="offer.hiddenPin">{{ tr('Portal pin hidden ·') }} {{ tr(offer.hiddenPin) }}</p>
      <div class="tools">
        <button @click="$emit('star')">{{ starred ? '★ Watching' : '☆ Watch' }}</button>
        <button v-if="mapOffer(offer)" @click="$emit('locate')">{{ tr('Show on map') }}</button>
        <a
          v-if="addressLink(offer.url)"
          :href="addressLink(offer.url)"
          target="_blank"
          rel="noopener noreferrer"
          >{{ tr('Original offer ↗') }}</a
        >
        <template v-for="(link, i) in offer.reposts" :key="link">
          <a v-if="addressLink(link)" :href="addressLink(link)" target="_blank" rel="noopener noreferrer">
            {{ tr('Matching ad') }} {{ i + 1 }} ↗
          </a>
        </template>
        <template v-for="other in offer.other_listings" :key="other.url">
          <a v-if="addressLink(other.url)" :href="addressLink(other.url)" target="_blank" rel="noopener noreferrer">
            {{ tr('Also on') }} {{ portalName(other.source) }} ↗
          </a>
        </template>
      </div>
      <h3>{{ tr('Notes on this device') }}</h3>
      <textarea v-model="note" :aria-label="tr('Notes')" rows="3"></textarea>
      <template v-if="similar.length">
        <h3>{{ tr('Possible matches') }}</h3>
        <button v-for="o in similar" :key="o.source + ':' + o.offer_id" @click="$emit('select', o)">
          {{ portalName(o.source) }} · {{ rentLabel(o, sale) }}
        </button>
      </template>
      <SaleInspection v-if="sale" :offer="offer" />
      <ComparableOffers v-if="offer.lifecycle === 'active'" :offer="offer" :sale="sale" />
      <h3>{{ tr('Asking history') }}</h3>
      <MapLoader v-if="detailsLoading" variant="inline" :label="$t('loading.history')" />
      <div class="line" v-for="p in offer.history" :key="p.observed_at">
        <small>{{ sofiaDate(p.observed_at) }} {{ p.baseline ? tr('· Snapshot') : '' }}</small>
        <b>{{ rentLabel(p, sale) }} · {{ areaLabel(p) }}</b>
      </div>
      <ListingHistory v-for="other in offer.other_listings" :key="key(other)"
        :label="portalName(other.source) + ' #' + other.offer_id + tr(' · Price history')"
        :sale="sale" :history="offerHistories.get(key(other))"
        :loading="historyLoading.has(key(other))" :error="historyError.has(key(other))"
        @load="loadHistory(other)" />
      <h3>{{ tr('Recent activity') }}</h3>
      <div class="line" v-for="e in events" :key="e.id">
        <small>{{ sofiaDate(e.at) }}</small
        ><b>{{ tr(labels[eventType(e)]) }}</b>
        <div v-for="change in changes(e)" :key="change">{{ change }}</div>
      </div>
    </article>
  </component>
</template>
<style scoped>
.inline article { padding: 4px; }
dialog {
  position: fixed;
  inset: 0 0 0 auto;
  margin: 0;
  width: min(460px, 100%);
  height: 100dvh;
  max-height: none;
  max-width: none;
  padding: 0;
  border: 0;
  color: inherit;
  background: var(--panel);
}
dialog::backdrop {
  background: #08090c99;
}
article {
  min-height: 100%;
  padding: 26px;
  overflow-wrap: anywhere;
}
article h2 {
  margin: 18px 0 6px;
}
article h3 {
  margin: 24px 0 10px;
}
.tools {
  margin-top: 16px;
}
textarea {
  width: 100%;
}
.line {
  padding: 9px 0;
  border-top: 1px solid var(--line);
}
small {
  display: block;
}
</style>
