<script setup lang="ts">
import SaleChoice from './SaleChoice.vue'
import MapLoader from '@/components/ui/MapLoader.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  addressLink,
  areaLabel,
  category,
  locationLabel,
  portalName,
  rentLabel,
  type AddressOffer,
} from '@/api/adresLocations'
import {
  searchCadastre,
  type PropertyHit,
  type CadastralBuildingKey,
  type CadastralUnit,
} from '@/api/cadastre'

const props = defineProps<{
  offer: AddressOffer
  sale?: boolean
  beginChoice: () => AbortController
  inline?: boolean
  refresh?: () => Promise<boolean>
  building?: CadastralBuildingKey
  units?: CadastralUnit[]
  unit?: CadastralUnit
}>()
const emit = defineEmits<{ open: [PropertyHit, string?]; choose: [string]; pin: []; end: [] }>()
const local = import.meta.env.VITE_LOCAL_GUEST === true
const match = computed(() => props.offer.resolution!)
const selected = computed(() =>
  match.value.candidates.find((c) => c.building_id === props.building?.building_id),
)
const query = ref('')
const hits = ref<PropertyHit[]>([])
const searchStatus = ref('')
const searching = ref(false)
let searchTask: AbortController | undefined
function cancelSearch() {
  searchTask?.abort()
  hits.value = []
  searchStatus.value = ''
  searching.value = false
}
watch(query, cancelSearch)
onBeforeUnmount(cancelSearch)
async function search() {
  cancelSearch()
  const task = new AbortController()
  searchTask = task
  searching.value = true
  try {
    const results = await searchCadastre(
      match.value.version,
      query.value.trim(),
      AbortSignal.any([task.signal, AbortSignal.timeout(8000)]),
    )
    if (task.signal.aborted) return
    hits.value = results.slice(0, 20)
    searchStatus.value =
      results.length > 20
        ? 'First 20 buildings. Narrow the address.'
        : results.length
          ? 'Select a result to inspect it.'
          : 'No results in the current dataset.'
  } catch {
    if (!task.signal.aborted) searchStatus.value = 'Search unavailable. Try again.'
  } finally {
    if (searchTask === task) searching.value = false
  }
}
const busy = ref(false)
const message = ref('')
const reason = ref('')
const key = ref('')
const action = ref('confirm')
const sameVersion = computed(() => !props.building || props.building.version === match.value.version)
const comparable = computed(() => !!props.offer.area_sqm && !props.offer.area_max_sqm)
const hints = computed(() => {
  if (!comparable.value) return []
  return (props.units ?? []).filter(
    (u) => u.area && Math.abs(u.area - props.offer.area_sqm!) <= 0.03 * u.area,
  )
})
function evidence(u: CadastralUnit) {
  const values = [
    u.kind === 'other' ? u.purpose : u.kind,
    u.floor && 'floor ' + u.floor,
    u.area && Number(u.area.toFixed(2)) + ' m²',
  ]
  if (u.area && comparable.value)
    values.push('Δ ' + Number((u.area - props.offer.area_sqm!).toFixed(2)) + ' m²')
  if (
    u.kind === 'apartment' &&
    ['Shop', 'Office', 'Bar & Restaurant', 'Workshop / warehouse'].includes(category(props.offer))
  )
    values.push('Use differs')
  if (props.offer.floor != null && u.floor && !u.floor.split(', ').includes(String(props.offer.floor)))
    values.push('Check floor')
  return values.filter(Boolean).join(' · ')
}
watch(
  () =>
    [props.building?.building_id, props.unit?.id, match.value.fingerprint, match.value.revision].join('/'),
  () => {
    reason.value = ''
    action.value = 'confirm'
    message.value = ''
    key.value = ''
  },
)
async function save() {
  if (busy.value) return
  busy.value = true
  message.value = ''
  const r = match.value
  try {
    const response = await fetch('/api/cadastre/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key.value.trim() },
      body: JSON.stringify({
        source: props.offer.source,
        offer_id: String(props.offer.offer_id),
        version: r.version,
        fingerprint: r.fingerprint,
        revision: r.revision,
        action: action.value,
        reason: reason.value.trim(),
        building_id: action.value === 'clear' ? undefined : props.building?.building_id,
        unit_id: action.value === 'confirm' ? props.unit?.id : undefined,
      }),
    })
    const refreshed = (response.ok || response.status === 409) && await props.refresh?.()
    message.value = response.ok
      ? !refreshed
        ? 'Saved. Refresh to reload offers.'
        : 'Decision saved.'
      : response.status === 403
        ? 'Invalid reviewer key.'
        : response.status === 409
          ? 'Data changed. Recheck the selection.'
          : 'Decision could not be saved.'
  } catch {
    message.value = 'Could not reach GeoPulse. Refresh before retrying.'
  } finally {
    key.value = ''
    busy.value = false
  }
}
</script>

<template>
  <section class="review">
    <div class="line">
      <a :href="addressLink(offer.url)" target="_blank" rel="noopener noreferrer"
        >{{ portalName(offer.source) }} ↗</a
      >
      <button v-if="!inline" @click="emit('end')">End review</button>
    </div>
    <strong>{{ offer.property_type }} · {{ areaLabel(offer) }} · {{ rentLabel(offer, sale) }}</strong>
    <span
      >{{ offer.neighborhood || 'Sofia' }}{{ offer.floor != null ? ' · Floor ' + offer.floor : '' }} ·
      {{ locationLabel(match) }}</span
    >
    <small v-if="sale && match.candidates.length">Approximate portal pin · Up to 25 candidates within 25 m. No unit confirmed.</small>
    <small v-if="match.shared">Other offers share this pin.</small>
    <small v-if="match.building_id">Linked to {{ match.unit_id || match.building_id }}</small>
    <small v-else-if="offer.hiddenPin">Search by published address or ID, or select a building.</small>
    <small v-else-if="match.status === 'land'"
      >Parcel boundaries are unavailable. The map shows neighborhood context only.</small
    >
    <small v-else-if="offer.lat == null"
      >No portal pin. Search by published address or ID, or select a building.</small
    >
    <div class="line" v-else>
      <button v-if="!inline" @click="emit('pin')">Original pin</button>
      <small>{{
        match.candidates.length ? (inline ? 'Unverified candidates' : 'Amber outlines · unverified') : 'No candidate within 25 m'
      }}</small>
    </div>
    <select
      v-if="match.candidates.length"
      aria-label="Candidate buildings"
      :value="selected?.building_id || ''"
      @change="
        emit(
          'open',
          match.candidates.find((c) => c.building_id === ($event.target as HTMLSelectElement).value)!,
        )
      "
    >
      <option disabled value="">Inspect a nearby building</option>
      <option v-for="c in match.candidates" :key="c.building_id" :value="c.building_id">
        {{ c.covers ? 'Contains pin' : c.distance + ' m' }} · {{ c.address || 'No address' }} ·
        {{ c.building_id }}
      </option>
    </select>
    <details v-if="match.status !== 'land'" :open="offer.lat == null && !building">
      <summary>Find by address or cadastral ID</summary>
      <form @submit.prevent="search">
        <input
          v-model="query"
          type="search"
          aria-label="Cadastral address or ID"
          placeholder="Любен Каравелов 62 or ID"
          required
          minlength="3"
          maxlength="120"
        />
        <button>Search cadastre</button>
      </form>
      <MapLoader v-if="searching" variant="inline" :label="$t('loading.search')" />
      <small v-else-if="searchStatus" role="status">{{ searchStatus }}</small>
      <button v-for="h in hits" :key="h.building_id" @click="emit('open', h, h.unit_id)">
        {{ h.address }} · {{ h.unit_id || h.building_id }}
      </button>
    </details>
    <small
      v-if="match.status !== 'land' && building && !selected && match.building_id !== building.building_id"
      >Manually selected building outside the shortlist.</small
    >
    <small v-if="!sameVersion">Dataset changed. Refresh the listing before reviewing.</small>
    <SaleChoice :begin="beginChoice" v-if="sale && match.status !== 'land'" :offer="offer" :building="building" @open="emit('open', $event)" />
    <small v-if="unit">{{ evidence(unit) }}</small>
    <details v-else-if="hints.length" class="hints">
      <summary>{{ hints.length }} within 3% of listed area · unverified</summary>
      <button v-for="u in hints" :key="u.id" @click="emit('choose', u.id)">
        {{ u.id }} · {{ evidence(u) }}
      </button>
    </details>
    <details
      v-if="!sale && local && refresh && match.status !== 'land' && sameVersion && (building || match.revision)"
      class="decision"
    >
      <summary>Review decision{{ match.rejected ? ' · ' + match.rejected + ' rejected' : '' }}</summary>
      <form @submit.prevent="save">
        <select v-model="action" aria-label="Decision" required>
          <option v-if="building" value="confirm">Confirm {{ unit?.id || building.building_id }}</option>
          <option v-if="selected && !match.building_id" value="reject">Reject this building</option>
          <option v-if="match.revision" value="clear">Reset all decisions for this offer</option>
        </select>
        <small
          >Require independent evidence. A nearby pin or similar area alone cannot confirm a property.</small
        >
        <textarea v-model="reason" placeholder="Evidence and reason" required minlength="5" maxlength="800" />
        <small>Get the local key with <code>docker compose exec api cat /tmp/rental-review.key</code></small>
        <input v-model="key" type="password" autocomplete="off" placeholder="Local reviewer key" required />
        <button :disabled="busy || (!building && action !== 'clear')">
          <MapLoader v-if="busy" variant="inline" :label="$t('loading.saving')" />
          <template v-else>Save decision</template>
        </button>
      </form>
    </details>
    <small v-if="message" role="status">{{ message }}</small>
  </section>
</template>
<style scoped>
.review,
form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 7px;
  font-size: 13px;
}
.review {
  border-left: 3px solid #e6a239;
  padding: 4px 0 4px 9px;
  overflow-wrap: anywhere;
}
.line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
button,
a {
  color: var(--color-accent);
  background: none;
  border: 0;
  text-align: left;
  padding: 0;
  cursor: pointer;
}
summary {
  cursor: pointer;
}
select,
input,
textarea {
  background: var(--color-bg-elevated);
  color: var(--color-text);
  border: 1px solid var(--color-border);
  border-radius: 6px;
  font: inherit;
  width: 100%;
  padding: 7px;
  box-sizing: border-box;
}
small {
  font-size: 12px;
  color: var(--color-muted-light);
}
form,
details button {
  margin-top: 8px;
}
form button {
  text-align: center;
  padding: 8px;
  background: var(--color-accent);
  color: white;
  border-radius: 6px;
}
</style>
