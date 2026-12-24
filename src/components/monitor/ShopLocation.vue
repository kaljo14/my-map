<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { tr } from '@/language'
import { mapOffer, sofiaDate, type AddressOffer } from '@/api/adresLocations'
import { key } from '@/api/monitor'
import httpClient from '@/api/httpClient'
import type { Location } from '@/composables/buildingPicker'
import AppSelect from '@/components/ui/AppSelect.vue'
import { askingSnapshot, evidenceOptions, inSofia, nearbyCategories, readSite, signature, siteFor, siteMap,
  type ShopSite, type NearbyRow, type SiteEvidence } from './shopSite'
const ShopPinMap = defineAsyncComponent(() => import('./ShopPinMap.vue'))
const props = defineProps<{ offer: AddressOffer; sites: ShopSite[]; saveFailed: boolean }>()
const emit = defineEmits<{ change: [id: string, site?: ShopSite] }>()
const saved = computed(() => siteFor(props.sites, props.offer))
const older = computed(() => !saved.value && props.sites.some(s => s.id === key(props.offer)))
const portal = computed(() => {
  const p = mapOffer(props.offer)
  return p && inSofia(p) ? p : undefined
})
const clue = computed(() => props.offer.street_clue)
const open = ref(false)
const lat = ref('')
const lng = ref('')
const point = computed(() => readSite(lat.value, lng.value))
const evidence = ref<SiteEvidence>('candidate')
const rows = shallowRef<NearbyRow[]>()
const selected = ref('grocery store')
const row = computed(() => rows.value?.find(r => r.category === selected.value))
const nearby = computed(() => row.value?.businesses ?? [])
const loading = ref(false)
const failed = ref(false)
const edited = ref(false)
let request: AbortController | undefined
function place(p?: Location) {
  lat.value = p ? String(+p.lat.toFixed(7)) : ''
  lng.value = p ? String(+p.lng.toFixed(7)) : ''
  edited.value = true
}
function reset() {
  place(saved.value ?? portal.value)
  evidence.value = saved.value?.evidence ?? 'candidate'
  edited.value = false
}
function cancel() {
  request?.abort()
  request = undefined
  loading.value = false
}
watch([lat,lng], () => {
  cancel()
  failed.value = false
  rows.value = undefined
  evidence.value = 'candidate'
}, { flush: 'sync' })
watch(() => signature(props.offer), reset, { immediate: true })
watch([saved, portal], () => {
  if (edited.value) return
  // Saving the point already on screen must not invalidate its area report.
  if (saved.value && point.value && saved.value.lat === point.value.lat && saved.value.lng === point.value.lng) {
    evidence.value = saved.value.evidence
  } else reset()
})
onBeforeUnmount(cancel)

function save() {
  if (!point.value) return
  const id = key(props.offer)
  emit('change', id, { ...point.value, id, district: props.offer.neighborhood ?? '',
    evidence: evidence.value, savedAt: new Date().toISOString(), signature: signature(props.offer),
    asking: askingSnapshot(props.offer) })
  edited.value = false
}
function remove() {
  edited.value = false
  emit('change', key(props.offer))
}
async function analyse() {
  if (!point.value) return
  cancel()
  const controller = new AbortController()
  request = controller
  loading.value = true
  failed.value = false
  rows.value = undefined
  try {
    const response = await httpClient.post('/api/rental-offers', {
      view: 'nearby', lat: String(point.value.lat), lng: String(point.value.lng),
    }, AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]))
    if (!response.ok || response.headers.get('X-Market-View') !== 'nearby') throw Error('Nearby data unavailable')
    const data = await response.json()
    if (data.radius !== 500 || !nearbyCategories.every(c => data.categories.some((r: NearbyRow) => r.category === c.id))) {
      throw Error('Incomplete nearby data')
    }
    if (request === controller) rows.value = data.categories
  } catch {
    if (request === controller) failed.value = true
  } finally {
    if (request === controller) { loading.value = false; request = undefined }
  }
}
</script>
<template>
  <div class="shop-location">
    <div class="place-label">
      <strong>{{ tr('Shop location') }}</strong>
      <span v-if="saved">{{ tr(evidenceOptions.find(e => e.value === saved!.evidence)!.label) }}</span>
    </div>
    <p v-if="offer.address_text">{{ offer.address_text }}</p>
    <p v-if="clue?.source === 'imot_url'" class="clue">
      {{ tr('Street clue from Imot.bg link') }} · <b>{{ clue.kind }}. {{ clue.name }}</b>
      <small>{{ tr('Unverified street name. Ask for the exact entrance.') }}</small>
    </p>
    <small v-if="older">{{ tr('The ad details changed. Review the saved pin before replacing it.') }}</small>
    <small v-if="saved">{{ saved.lat.toFixed(5) }}, {{ saved.lng.toFixed(5) }} · {{ sofiaDate(saved.savedAt) }}</small>
    <small v-else-if="!portal">{{ tr('No reliable pin. Choose a possible site or enter coordinates from the advertiser.') }}</small>
    <button class="launch" type="button" :aria-expanded="open" @click="open = !open">
      {{ open ? tr('Hide location tools') : tr('Check nearby businesses') + ' · 500 ' + tr('m') }} {{ open ? '−' : '+' }}
    </button>
    <template v-if="open">
      <small>{{ tr('Tap the entrance on the map or enter a point in Sofia. The portal pin stays unchanged.') }}</small>
      <ShopPinMap :point="point" :district="offer.neighborhood ?? ''" :nearby="nearby" :checked="!!rows" @place="place" />
      <div class="coords">
        <label>{{ tr('Latitude') }}<input v-model="lat" inputmode="decimal" placeholder="42.69" @input="edited = true" /></label>
        <label>{{ tr('Longitude') }}<input v-model="lng" inputmode="decimal" placeholder="23.32" @input="edited = true" /></label>
      </div>
      <small v-if="(lng || lat) && !point" role="alert">{{ tr('Enter valid coordinates in Sofia.') }}</small>
      <div class="tools">
        <button type="button" class="primary" :disabled="!point || loading" @click="analyse">
          {{ loading ? tr('Loading…') : tr('Check 500 m radius') }}
        </button>
        <button v-if="edited" type="button" @click="reset">{{ tr('Reset') }}</button>
      </div>
      <small v-if="point && evidence === 'candidate'">{{ tr('This pin is an estimate. Verify the entrance before relying on counts.') }}</small>
      <small v-if="failed" role="alert">{{ tr('Nearby businesses unavailable. Try again.') }}</small>
      <div v-if="rows" class="nearby">
        <strong>{{ tr('Businesses within 500 m') }}</strong>
        <small>{{ tr('Select a category to see up to ten nearest records. Distances are straight-line estimates.') }}</small>
        <div class="breakdown">
          <button v-for="c in nearbyCategories" :key="c.id" type="button"
            :aria-pressed="selected === c.id" @click="selected = c.id">
            {{ tr(c.label) }} <b>{{ rows.find(r => r.category === c.id)?.count ?? '—' }}</b>
          </button>
        </div>
        <template v-if="row">
          <small v-if="row.count == null">{{ tr('No usable records for this category.') }}</small>
          <template v-else>
            <small>{{ tr('Latest category record') }} · {{ row.latest ? sofiaDate(row.latest) : tr('Date unknown') }}</small>
            <small v-if="!row.count">{{ tr('No matches in the available records.') }}</small>
            <ol>
              <li v-for="business in nearby" :key="business.id">
                <span>{{ business.name }}<small>{{ business.seen ? sofiaDate(business.seen) : tr('Date unknown') }}</small></span>
                <b>{{ business.metres }} {{ tr('m') }}</b>
              </li>
            </ol>
          </template>
        </template>
        <small>{{ tr('Only records marked operational. Coverage may be incomplete. Verify current trading status.') }}</small>
      </div>
      <div class="save-pin">
        <strong>{{ tr('Save to Watchlist') }}</strong>
        <AppSelect v-model="evidence" :options="evidenceOptions" :aria-label="tr('Location evidence')" />
        <div class="tools">
          <button :disabled="!point" type="button" @click="save">{{ saved || older ? tr('Update pin') : tr('Save pin') }}</button>
          <button v-if="saved || older" type="button" @click="remove">{{ tr('Remove pin') }}</button>
        </div>
        <small v-if="saveFailed" role="alert">{{ tr('Could not save your location changes in this browser.') }}</small>
        <small>{{ tr('Saved in this browser for this listing. Select two saved pins in Watchlist to compare.') }}</small>
        <RouterLink v-if="point" :to="siteMap([point])!" target="_blank" rel="noopener">{{ tr('Open map with coordinates') }} ↗</RouterLink>
      </div>
    </template>
  </div>
</template>
<style scoped>
.shop-location, .nearby, .save-pin { display: grid; grid-template-columns: minmax(0,1fr); gap: 9px; }
.shop-location { padding: 14px; border: 1px solid var(--line); border-radius: 12px; margin: 14px 0; }
.shop-location strong { font-size: 15px; letter-spacing: normal; }
.place-label, .nearby li { display: flex; justify-content: space-between; gap: 6px; align-items: baseline; }
.place-label { flex-wrap: wrap; }
.place-label span, .shop-location a { color: var(--accent); font-size: 12px; }
.shop-location small { display: block; font-size: 12px; line-height: 1.5; }
.clue b { text-transform: capitalize; }
.shop-location p, .shop-location .tools { margin: 0; }
.monitor button.launch { text-align: left; color: var(--accent); }
.coords, .breakdown { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.coords label { font-size: 12px; }
.coords input { display: block; width: 100%; }
.monitor .breakdown button { text-align: left; padding: 8px; font-size: 12px; min-height: 44px; }
.breakdown b { color: var(--accent); font-size: 16px; }
.breakdown button[aria-pressed=true] { border-color: var(--accent); background: #ffad8b12; }
.nearby ol { padding: 0; margin: 0; }
.nearby li, .save-pin { padding-top: 8px; border-top: 1px solid var(--line); }
.nearby li { padding-bottom: 6px; }
.nearby li b { white-space: nowrap; }
.save-pin :deep(.app-select) { max-width: 100%; }
</style>
