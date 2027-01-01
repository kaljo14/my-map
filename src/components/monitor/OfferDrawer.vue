<script setup lang="ts">
import { businessSelector } from '@/businessSelector'
import { isCommercialEvent, isCommercialOffer } from '@/composables/commercialListings'
import MetroNearby from '@/components/MetroNearby.vue'
import { tr } from '@/language'
import { houseLocation } from '@/api/houseLocations'
import AppSelect from '@/components/ui/AppSelect.vue'
import MapLoader from '@/components/ui/MapLoader.vue'
import OfferPhoto from '@/components/OfferPhoto.vue'
import TimeOnMarket from '@/components/TimeOnMarket.vue'
import SaleInspection from '@/components/map/SaleInspection.vue'
import ComparableOffers from '@/components/ComparableOffers.vue'
import ListingHistory from '@/components/ListingHistory.vue'
import PriceEvent from '@/components/PriceEvent.vue'
import { useOfferHistories } from '@/composables/useOfferHistories'
import { computed, onMounted, onUnmounted, ref, toRef, watch } from 'vue'
import OfferEvidence from './OfferEvidence.vue'
import ShopLocation from './ShopLocation.vue'
import type { ShopSite } from './shopSite'
import { askingChange, typeLabel } from './offerEvidence'
import {
  addressLink,
  allowsLocalReview,
  areaLabel,
  category,
  locationLabel,
  mapOffer,
  portalName,
  rentLabel,
  sofiaDate,
  type AddressOffer,
} from '@/api/adresLocations'
import { key, changes, eventType, labels, localDay, type Event, type MarketPage } from '@/api/monitor'
import { actions, type FollowUp, type FollowUpAction } from './useFollowUps'
const props = defineProps<{
  inline?: boolean
  detailsLoading?: boolean
  offer: AddressOffer
  market: MarketPage
  now: number
  events: Event[]
  selectedEvent?: Event
  sale: boolean
  oblast?: boolean
  starred: boolean
  followUp?: FollowUp
  followUpFailed: boolean
  similar: AddressOffer[]
  sites: ShopSite[]
  siteSaveFailed: boolean
  siteSaved?: boolean
}>()
const { offerHistories, historyLoading, historyError, loadHistory, clearHistory } =
  useOfferHistories(toRef(props, 'sale'), undefined, toRef(props, 'oblast', false))
const eligible = computed(() => !businessSelector || isCommercialOffer(props.offer))
const matches = computed(() => props.similar.filter(o =>
  (!businessSelector || isCommercialOffer(o, props.offer.property_type)) && allowsLocalReview(props.offer, o)))
// Repost URLs and grouped ad IDs carry no independent property type.
const related = computed(() => businessSelector ? undefined : props.offer)
const duplicates = computed(() => businessSelector
  ? props.offer.possible_duplicates?.filter(other => props.market.offers?.some(o =>
      key(o) === key(other) && o.url === other.url && isCommercialOffer(o, 'Shop') && allowsLocalReview(props.offer, o)))
  : props.offer.possible_duplicates)
const visibleEvent = (event: Event) => !businessSelector ||
  (key(event) === key(props.offer) && isCommercialEvent(event))
const activity = computed(() => props.events.filter(visibleEvent))
const shop = computed(() => businessSelector && !props.sale && category(props.offer) === 'Shop' && props.offer.lifecycle === 'active')
const comparison = computed(() => askingChange(props.offer, props.sale))
watch([() => props.sale, () => props.oblast, () => props.offer.scraped_at], clearHistory)
onUnmounted(clearHistory)
const note = defineModel<string>()
defineEmits<{
  close: []; star: []; locate: []; select: [o: Pick<AddressOffer, 'source' | 'offer_id'>]
  saveSite: [offer: AddressOffer]
  changeSite: [id: string, site?: ShopSite]
  schedule: [offer: AddressOffer, action: FollowUpAction, due: string]
  finish: [id: string]
}>()
const action = ref<FollowUpAction>('call')
const due = ref('')
watch(() => props.followUp, item => {
  action.value = item?.action ?? 'call'
  due.value = item?.due ?? localDay(props.now)
}, { immediate: true })
const box = ref<HTMLDialogElement>()
onMounted(() => {
  if (!props.inline) box.value?.showModal()
})
</script>
<template>
  <component v-if="eligible" :is="inline ? 'div' : 'dialog'" ref="box" :class="{ inline }"
    @keydown.esc="inline && $emit('close')" @cancel.prevent="$emit('close')" @click.self="$emit('close')" :aria-label="tr('Offer details')">
    <article>
      <button style="float: right" @click="$emit('close')">{{ inline ? tr('← Offers') : tr('Close ×') }}</button>
      <small>{{ portalName(offer.source) }}</small>
      <h2>{{ typeLabel(category(offer)) }} · {{ offer.neighborhood || tr(oblast ? 'Sofia Oblast' : 'Sofia') }}</h2>
      <PriceEvent v-if="selectedEvent && visibleEvent(selectedEvent)" :event="selectedEvent" :sale="sale" />
      <OfferPhoto :offer="offer" :sale="sale" :oblast="oblast" />
      <p>{{ rentLabel(offer, sale) }} · {{ areaLabel(offer) || tr('Area unknown') }}</p>
      <OfferEvidence :offer="offer" :sale="sale" :oblast="oblast" :market="market" :now="now" detail />
      <p v-if="offer.resolution && ['needs_review', 'land', 'approximate'].includes(offer.resolution.status)">
        {{ locationLabel(offer.resolution) }}
      </p>
      <p v-if="offer.hiddenPin">{{ tr('Portal pin hidden ·') }} {{ tr(offer.hiddenPin) }}</p>
      <MetroNearby v-if="!oblast" :offer="offer" />
      <div class="tools">
        <button @click="$emit('star')">{{ starred ? tr('★ Watching') : tr('☆ Watch') }}</button>
        <button v-if="businessSelector && !oblast && offer.source" @click="$emit('saveSite', offer)">{{ tr(siteSaved ? 'Saved to Watchlist' : 'Save as site') }}</button>
        <button v-if="oblast ? houseLocation(offer) : mapOffer(offer)" @click="$emit('locate')">{{ tr('Show on map') }}</button>
        <a
          v-if="addressLink(offer.url, oblast)"
          :href="addressLink(offer.url, oblast)"
          target="_blank"
          rel="noopener noreferrer"
          >{{ tr('Original offer ↗') }}</a
        >
        <template v-for="(link, i) in related?.reposts" :key="link">
          <a v-if="addressLink(link, oblast)" :href="addressLink(link, oblast)" target="_blank" rel="noopener noreferrer">
            {{ tr('Matching ad') }} {{ i + 1 }} ↗
          </a>
        </template>
        <template v-for="other in related?.other_listings" :key="other.url">
          <a v-if="addressLink(other.url, oblast)" :href="addressLink(other.url, oblast)" target="_blank" rel="noopener noreferrer">
            {{ tr('Also on') }} {{ portalName(other.source) }} ↗
          </a>
        </template>
      </div>
      <template v-if="shop">
        <aside v-for="other in duplicates" :key="key(other)" class="match">
          <strong>{{ tr('Possible duplicate') }} · {{ portalName(other.source) }}</strong>
          <TimeOnMarket :offer="other" />
          <small>{{ tr('Same district, area and monthly asking rent.') }}
            {{ other.vat === 'unknown' ? tr('VAT unknown') : tr('Same VAT label') }}
            <template v-if="other.evidence === 'nearby_pins'"> · {{ tr('Pins apart') }} {{ other.distance_m }} {{ tr('m') }}</template>
            <template v-else-if="other.evidence === 'same_floor'"> · {{ tr('Same floor') }}</template>
          </small>
          <small>{{ tr('Unconfirmed. Each ad keeps its own location and price history.') }}</small>
          <button @click="$emit('select', other)">{{ tr('Review other ad') }} · {{ areaLabel(other) }} · {{ rentLabel(other) }} →</button>
        </aside>
        <ComparableOffers :offer="offer" :sale="false" :publication="market.version" expanded />
        <ShopLocation :offer="offer" :sites="sites" :save-failed="siteSaveFailed" @change="(id, site) => $emit('changeSite', id, site)" />
      </template>
      <form v-if="offer.source" class="follow-up" @submit.prevent="$emit('schedule', offer, action, due)">
        <h3>{{ tr('Follow-up') }}</h3>
        <small>{{ tr('Saved in Watchlist on this browser. No reminders are sent.') }}</small>
        <div class="tools">
          <AppSelect v-model="action" :options="actions" :aria-label="tr('Next action')" />
          <input type="date" required min="1900-01-01" max="9999-12-30" v-model="due" :aria-label="tr('Due date in Sofia')" />
          <button type="submit" :disabled="!due || (followUp?.action === action && followUp.due === due)">
            {{ !followUp ? tr('Add follow-up') : followUp.action === action && followUp.due === due ? tr('Saved') : tr('Update follow-up') }}
          </button>
          <button v-if="followUp" type="button" @click="$emit('finish', followUp.id)">{{ tr('Mark done') }}</button>
        </div>
        <p v-if="followUpFailed" role="alert">{{ tr('Could not access follow-ups in this browser.') }}</p>
      </form>
      <h3>{{ tr('Notes on this device') }}</h3>
      <textarea v-model="note" :aria-label="tr('Notes')" rows="3"></textarea>
      <template v-if="!shop && matches.length">
        <h3>{{ tr('Possible matches') }}</h3>
        <button v-for="o in matches" :key="o.source + ':' + o.offer_id" @click="$emit('select', o)">
          {{ portalName(o.source) }} · {{ rentLabel(o, sale) }}
          <TimeOnMarket :offer="o" />
        </button>
      </template>
      <SaleInspection v-if="sale && !oblast" :offer="offer" />
      <ComparableOffers v-if="!oblast && !shop && offer.lifecycle === 'active'" :offer="offer" :sale="sale" />
      <h3>{{ tr('Asking history') }}</h3>
      <MapLoader v-if="detailsLoading" variant="inline" :label="$t('loading.history')" />
      <div v-if="comparison && offer.asking" class="asking-period">
        <small>{{ tr('Latest comparable period') }} · {{ portalName(offer.source) }}</small>
        <strong>{{ comparison.first }} → {{ comparison.last }}</strong>
        <b>{{ tr('Net change') }} · {{ comparison.net }}</b>
        <small>{{ sofiaDate(offer.asking.first_at) }} → {{ sofiaDate(offer.asking.last_at) }} {{ tr('Sofia') }}</small>
        <dl>
          <div><dt>{{ tr('Calendar days between sightings') }}</dt><dd>{{ comparison.days }}</dd></div>
          <div><dt>{{ tr('Price cuts') }}</dt><dd>{{ offer.asking.cuts }}</dd></div>
          <div><dt>{{ tr('Price rises') }}</dt><dd>{{ offer.asking.rises }}</dd></div>
          <div v-if="comparison.firstCutDays != null">
            <dt>{{ tr('Days to first cut') }}</dt>
            <dd>{{ comparison.firstCutDays === 0 ? tr('Same day') : comparison.firstCutDays }}</dd>
          </div>
        </dl>
        <small>{{ tr('This ad only. A relisting or a change in comparable terms starts a new period.') }}</small>
      </div>
      <div class="line" v-for="p in offer.history" :key="p.observed_at">
        <small>{{ sofiaDate(p.observed_at) }} {{ p.baseline ? tr('· Snapshot') : '' }}</small>
        <b>{{ rentLabel(p, sale) }} · {{ areaLabel(p) }}</b>
      </div>
      <ListingHistory v-for="other in related?.other_listings" :key="key(other)"
        :label="portalName(other.source) + ' #' + other.offer_id + tr(' · Price history')"
        :sale="sale" :history="offerHistories.get(key(other))"
        :loading="historyLoading.has(key(other))" :error="historyError.has(key(other))"
        @load="loadHistory(other)" />
      <h3>{{ tr('Recent activity') }}</h3>
      <div class="line" v-for="e in activity" :key="e.id">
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
.match { display: grid; gap: 6px; border-left: 2px solid var(--accent); margin: 14px 0; padding: 4px 0 4px 12px; }
.match strong { font-size: 14px; letter-spacing: normal; color: var(--accent); }
.asking-period {
  display: grid;
  gap: 5px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #ffffff04;
  padding: 14px;
  margin-bottom: 12px;
  font-variant-numeric: tabular-nums;
}
.asking-period strong { font-size: 17px; }
.asking-period b { color: var(--accent); }
.asking-period dl { margin: 6px 0; font-size: 13px; }
.asking-period dl div { display: flex; gap: 8px; justify-content: space-between; }
.asking-period dd { margin: 0; font-weight: 650; }
.line {
  padding: 9px 0;
  border-top: 1px solid var(--line);
}
small {
  display: block;
}
</style>
