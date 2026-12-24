<script setup lang="ts">
import { tr, regionalLocale } from '@/language'
import AppSelect from '@/components/ui/AppSelect.vue'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { addressLink, areaLabel, portalName, rentLabel, sofiaDate, type AddressOffer, type Portal } from '@/api/adresLocations'
import { fetchMarketPage, key, sameComparison, type MarketPage } from '@/api/monitor'
import MapLoader from '@/components/ui/MapLoader.vue'

const props = defineProps<{ offer: AddressOffer; sale: boolean; publication?: string }>()
const portals: Portal[] = ['address', 'bgproperties', 'home2u', 'imoti', 'imot']
const open = ref(false)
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
  const previous = more ? page.value : undefined
  if (more && !previous?.next_offer) return
  const params = new URLSearchParams({
    offer_source: props.offer.source ?? 'address', offer: String(props.offer.offer_id),
    band: band.value, source: source.value, limit: '10', ...previous?.next_offer,
  })
  const task = new AbortController()
  request = task
  loading.value = true
  error.value = false
  try {
    const next = await fetchMarketPage(props.sale, 'comparables', params,
      AbortSignal.any([task.signal, AbortSignal.timeout(8000)]))
    if (request !== task || task.signal.aborted) return
    if (previous) {
      if (!sameComparison(previous, next)) {
        page.value = undefined
        return load()
      }
      next.offers = [...new Map([...previous.offers, ...next.offers].map(o => [key(o), o])).values()]
    }
    page.value = next
  } catch {
    if (!task.signal.aborted) error.value = true
  } finally {
    if (request === task) loading.value = false
  }
}
watch([open, source, band, () => props.publication, () => props.sale, () => key(props.offer), () => props.offer.scraped_at], () => {
  cancel()
  page.value = undefined
  if (open.value) void load()
}, { flush: 'sync' })
onBeforeUnmount(cancel)

function difference(rate: number, median: number) {
  const change = 100 * (rate / median - 1)
  if (Math.abs(change) < 0.05) return tr('At median')
  return Math.abs(change).toFixed(1) + '% ' + (change > 0 ? tr('above') : tr('below')) + tr(' median')
}
function rate(n: number) {
  return '€' + n.toLocaleString(regionalLocale.value, { maximumFractionDigits: 2 }) + tr('/m²') + (props.sale ? '' : tr('/mo'))
}
</script>

<template>
  <details class="comparables" @toggle="open = ($event.target as HTMLDetailsElement).open">
    <summary>{{ tr('Compare asking prices per m²') }}</summary>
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
      <p v-if="comparison.median != null">{{ tr('Median ·') }} <b>{{ rate(comparison.median) }}</b><br>
        {{ difference(comparison.rate, comparison.median) }}</p>
      <p v-else>{{ tr('At least 10 comparable offers are needed for a median.') }}</p>
      <small v-if="comparison.latest">{{ tr('Latest observation ·') }} {{ sofiaDate(comparison.latest) }} {{ tr('Sofia') }}</small>
      <ul v-if="page?.offers.length">
        <li v-for="peer in page.offers" :key="key(peer)">
          <a v-if="addressLink(peer.url)" :href="addressLink(peer.url)" target="_blank" rel="noopener noreferrer">
            {{ portalName(peer.source) }} #{{ peer.offer_id }} ↗
          </a>
          <span v-else>{{ portalName(peer.source) }} #{{ peer.offer_id }}</span>
          <span>{{ areaLabel(peer) }} · {{ rentLabel(peer, sale) }} · {{ rate(peer.price_per_sqm!) }}</span>
          <small v-if="peer.scraped_at">{{ sofiaDate(peer.scraped_at) }} {{ tr('Sofia') }}</small>
        </li>
      </ul>
    </template>
    <p v-else-if="page">{{ tr('Comparison needs an active, recently observed offer with district, property type, fixed EUR ask and single area.') }}</p>
    <MapLoader v-if="loading" variant="inline" :label="$t('loading.listings')" />
    <p v-else-if="error" role="status">{{ tr('Comparison unavailable.') }} <button @click="load(!!page?.next_offer)">{{ tr('Retry') }}</button></p>
    <button v-else-if="page?.next_offer" @click="load(true)">{{ tr('Show more comparable offers') }}</button>
  </details>
</template>

<style scoped>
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
