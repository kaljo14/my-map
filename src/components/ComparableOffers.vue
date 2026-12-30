<script setup lang="ts">
import { businessSelector } from '@/businessSelector'
import { isCommercialComparison, isCommercialOffer } from '@/composables/commercialListings'
import TimeOnMarket from '@/components/TimeOnMarket.vue'
import { tr, regionalLocale } from '@/language'
import AppSelect from '@/components/ui/AppSelect.vue'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { addressLink, areaLabel, portalName, rentLabel, sofiaDate, type AddressOffer, type Portal } from '@/api/adresLocations'
import { fetchMarketPageWithTimeout, key, sameComparison, type MarketPage } from '@/api/monitor'
import { applyMarketCursor, mergeMarketPage } from '@/api/marketPagination'
import MapLoader from '@/components/ui/MapLoader.vue'

const props = defineProps<{ offer: AddressOffer; sale: boolean; publication?: string; expanded?: boolean }>()
const eligible = computed(() => !businessSelector || isCommercialOffer(props.offer))
const portals: Portal[] = ['address', 'bgproperties', 'home2u', 'imoti', 'imot']
const open = ref(props.expanded)
const source = ref('')
const band = ref('20')
const page = shallowRef<MarketPage>()
const comparison = computed(() => page.value?.comparison)
const loading = ref(false)
const error = ref(false)
let request: AbortController | undefined

function cancel() {
  request?.abort()
  request = undefined
  loading.value = false
}

async function load(more = false) {
  cancel()
  if (!eligible.value) return
  const previous = more ? page.value : undefined
  if (more && !previous?.next_offer) return
  const params = new URLSearchParams({
    offer_source: props.offer.source ?? 'address', offer: String(props.offer.offer_id),
    band: band.value, source: source.value, limit: '10',
  })
  applyMarketCursor(params, previous?.next_offer)
  const task = new AbortController()
  request = task
  loading.value = true
  error.value = false
  try {
    const next = await fetchMarketPageWithTimeout(props.sale, 'comparables', params, task.signal)
    if (request !== task || task.signal.aborted) return
    if (businessSelector && !isCommercialComparison(props.offer, next)) {
      page.value = undefined
      throw Error('Unexpected comparable property type')
    }
    if (previous && !sameComparison(previous, next)) {
      page.value = undefined
      return load()
    }
    page.value = mergeMarketPage(previous, next, 'offers')
  } catch {
    if (!task.signal.aborted) error.value = true
  } finally {
    if (request === task) loading.value = false
  }
}
watch([open, source, band, () => props.publication, () => props.sale, () => key(props.offer), () => props.offer.scraped_at, () => props.offer.property_type], () => {
  cancel()
  page.value = undefined
  if (open.value) void load()
}, { flush: 'sync', immediate: true })
onBeforeUnmount(cancel)

function difference(rate: number, median: number, delta?: number | null) {
  const change = delta ?? 100 * (rate / median - 1)
  if (Math.abs(change) < 0.05) return tr('At median')
  const pct = Math.abs(change).toLocaleString(regionalLocale.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  return pct + '% ' + (change > 0 ? tr('above') : tr('below')) + tr(' median')
}
function monthly(n: number) {
  return '€' + n.toLocaleString(regionalLocale.value, { maximumFractionDigits: 2 }) + tr('/mo')
}
function rate(n: number) {
  return '€' + n.toLocaleString(regionalLocale.value, { maximumFractionDigits: 2 }) + tr('/m²') + (props.sale ? '' : tr('/mo'))
}
</script>

<template>
  <details v-if="eligible" class="comparables" :class="{ shop: expanded }" :open="open" @toggle="open = ($event.target as HTMLDetailsElement).open">
    <summary>{{ expanded ? tr('How does this rent compare?') : tr('Compare asking prices per m²') }}</summary>
    <div v-if="open" class="filters">
      <AppSelect v-model="band" :aria-label="tr('Comparable area range')"
        :options="[10, 20, 30].map(pct => ({ value: String(pct), label: tr('Area ±') + pct + '%' }))" />
      <AppSelect v-model="source" :aria-label="tr('Comparable listing portal')"
        :options="[{ value: '', label: 'All portals' }, ...portals.map(value => ({ value, label: portalName(value) }))]" />
    </div>
    <template v-if="comparison">
      <p>{{ comparison.district }} · {{ tr(comparison.category) }} {{ tr('· VAT') }} {{ tr(comparison.vat || 'unknown') }}</p>
      <p>{{ tr('Fixed EUR asks ·') }} {{ comparison.area }} {{ tr('m² ±') }}{{ band }}% · {{ comparison.sample }} {{ tr('comparable offers') }}</p>
      <p>{{ tr('This offer ·') }} <b>{{ rate(comparison.rate) }}</b></p>
      <div v-if="comparison.median != null" class="benchmark">
        <b>{{ tr('Median ·') }} {{ rate(comparison.median) }}</b>
        <strong>{{ difference(comparison.rate, comparison.median, comparison.delta_pct) }}</strong>
        <template v-if="expanded && comparison.median_monthly_eur != null && comparison.monthly_delta_eur != null">
          <div>{{ tr('At this size') }} · {{ monthly(comparison.median_monthly_eur) }}</div>
          <div v-if="comparison.monthly_delta_eur !== 0" class="gap">
            {{ monthly(Math.abs(comparison.monthly_delta_eur)) }}
            {{ comparison.monthly_delta_eur < 0 ? tr('below the district reference') : tr('above the district reference') }}
          </div>
          <small v-if="comparison.p25 != null && comparison.p75 != null">
            {{ tr('Middle 50%') }} · {{ rate(comparison.p25) }} – {{ rate(comparison.p75) }}
          </small>
        </template>
      </div>
      <template v-else>
        <p>{{ tr('At least 10 comparable offers are needed for a median.') }}</p>
        <div v-if="expanded && comparison.city_median != null" class="benchmark">
          <b>{{ tr('Sofia-wide reference') }} · {{ rate(comparison.city_median) }}</b>
          <small>{{ comparison.city_sample }} {{ tr('comparable offers') }} · {{ tr('Across districts with the same area and VAT filters.') }}</small>
        </div>
      </template>
      <small v-if="comparison.latest">
        <template v-if="expanded && comparison.portal_count">
          {{ tr('District portals') }} · {{ comparison.portal_count }}<br>
          <template v-if="comparison.oldest">{{ sofiaDate(comparison.oldest) }} – </template>
        </template>
        <template v-else>{{ tr('Latest observation ·') }} </template>
        {{ sofiaDate(comparison.latest) }} {{ tr('Sofia') }}</small>
      <small v-if="expanded" class="caveat">
        {{ tr('Asking rents only. Confirmed groups count once. Unverified ads may overlap.') }}
        {{ comparison.vat === 'unknown' ? tr('VAT treatment is unknown. Confirm it before comparing costs.') : '' }}
      </small>
      <component v-if="page?.offers.length" :is="expanded ? 'details' : 'div'">
        <summary v-if="expanded">{{ tr('View district listings') }} · {{ comparison.sample }}</summary>
        <ul>
        <li v-for="peer in page.offers" :key="key(peer)">
          <a v-if="addressLink(peer.url)" :href="addressLink(peer.url)" target="_blank" rel="noopener noreferrer">
            {{ portalName(peer.source) }} #{{ peer.offer_id }} ↗
          </a>
          <span v-else>{{ portalName(peer.source) }} #{{ peer.offer_id }}</span>
          <span>{{ areaLabel(peer) }} · {{ rentLabel(peer, sale) }} · {{ rate(peer.price_per_sqm!) }}</span>
          <TimeOnMarket :offer="peer" />
          <small v-if="peer.scraped_at">{{ sofiaDate(peer.scraped_at) }} {{ tr('Sofia') }}</small>
        </li>
        </ul>
        <button v-if="page?.next_offer && !loading && !error" @click="load(true)">{{ tr('Show more comparable offers') }}</button>
      </component>
    </template>
    <p v-else-if="page">{{ tr('Comparison needs an active, recently observed offer with district, property type, fixed EUR ask and single area.') }}</p>
    <MapLoader v-if="loading" variant="inline" :label="$t('loading.listings')" />
    <p v-else-if="error" role="status">{{ tr('Comparison unavailable.') }} <button @click="load(!!page?.next_offer)">{{ tr('Retry') }}</button></p>
  </details>
</template>

<style scoped>
.shop { margin-top: 16px; }
.shop > summary { font-size: 15px; }
.shop .benchmark { display: grid; gap: 5px; background: #ffad8b0a; border: 1px solid var(--line); padding: 12px; border-radius: 10px; margin: 10px 0; }
.shop .benchmark strong { font-size: 20px; font-variant-numeric: tabular-nums; color: var(--accent); }
.shop .gap { font-weight: 600; }
.shop .caveat { display: block; margin: 6px 0; }
.shop .filters :deep(.app-select) { min-width: 0; }
.benchmark > strong { display: block; font-size: inherit; letter-spacing: normal; }
.comparables { padding: 4px 0; overflow-wrap: anywhere; }
summary { cursor: pointer; font-weight: 600; padding: 6px 0; }
.filters { display: flex; gap: 6px; margin-bottom: 6px; }
.app-select { flex: 1; }
p { margin: 4px 0; }
ul { max-height: 240px; overflow: auto; }
li { display: grid; padding: 6px 0; border-top: 1px solid #444; }
a, button { color: #ffad8b; }
small { opacity: .85; }
@media (max-width: 767px), (pointer: coarse) {
  summary, button { min-height: 44px; padding: 12px 0; }
}
</style>
