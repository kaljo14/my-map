<script setup lang="ts">
import { tr } from '@/language'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { saleChoice, saleChoiceKey, saleReviewDetail } from '@/api/saleChoice'
import { searchCadastre, type CadastralBuildingKey, type PropertyHit } from '@/api/cadastre'
import type { AddressOffer } from '@/api/adresLocations'
import { accountId } from '@/services/auth'

const props = defineProps<{
  offer: AddressOffer
  building?: CadastralBuildingKey
  begin: () => AbortController
}>()
const emit = defineEmits<{ open: [target: PropertyHit] }>()
const account = computed(() => accountId.value || (import.meta.env.VITE_LOCAL_GUEST === true ? 'local-guest' : ''))
const storageKey = computed(() => account.value && saleChoiceKey(account.value, props.offer))
const raw = ref<string | null>(null)
const saved = computed(() => saleChoice(props.offer, raw.value))
const status = ref('')
let lookup: AbortController | undefined
const unavailable = 'Browser storage unavailable. Your choice could not be updated.'

function read() {
  lookup?.abort()
  raw.value = null
  status.value = ''
  if (!storageKey.value) return
  try {
    raw.value = localStorage.getItem(storageKey.value)
  } catch {
    status.value = unavailable
  }
}
watch([storageKey, () => props.offer.resolution?.version, () => props.offer.resolution?.fingerprint], read,
  { immediate: true, flush: 'sync' })
function storageChanged(event: StorageEvent) {
  if (event.key === null || event.key === storageKey.value) read()
}
onMounted(() => window.addEventListener('storage', storageChanged))
onBeforeUnmount(() => {
  lookup?.abort()
  window.removeEventListener('storage', storageChanged)
})

// Never replace or delete a newer choice read by a different tab.
function write(id?: string) {
  if (!storageKey.value) return
  try {
    if (localStorage.getItem(storageKey.value) !== raw.value) {
      read()
      status.value = 'Saved choice changed in another tab. Review it before updating.'
      return
    }
    const match = props.offer.resolution!
    const value = id ? JSON.stringify({ id, version: match.version, fingerprint: match.fingerprint }) : null
    if (value) localStorage.setItem(storageKey.value, value)
    else localStorage.removeItem(storageKey.value)
    raw.value = value
    status.value = id ? 'Building saved on this browser.' : 'Saved building removed.'
  } catch {
    status.value = unavailable
  }
}

async function verify(id: string, save: boolean) {
  if (!storageKey.value) return
  const task = props.begin()
  lookup = task
  status.value = 'Checking building…'
  task.signal.addEventListener('abort', () => {
    if (lookup === task && status.value === 'Checking building…') status.value = ''
  }, { once: true })
  const signal = AbortSignal.any([task.signal, AbortSignal.timeout(8000)])
  try {
    const match = props.offer.resolution!
    const latest = await saleReviewDetail(props.offer, signal)
    if (task.signal.aborted) return
    if (!latest || latest.resolution?.version !== match.version || latest.resolution.fingerprint !== match.fingerprint) {
      status.value = 'Listing or dataset changed. Refresh the offer and review the building again.'
      return
    }
    const hits = await searchCadastre(match.version, id, signal)
    if (task.signal.aborted) return
    const target = hits.find(h => h.building_id === id)
    if (!target) throw Error()
    if (save) write(id)
    else {
      status.value = ''
      emit('open', target)
    }
  } catch {
    if (!task.signal.aborted) status.value = 'Building unavailable. Refresh the offer and try again.'
  }
}
function remove() {
  lookup?.abort()
  write()
}
</script>

<template>
  <div v-if="storageKey" class="choice">
    <small>{{ tr('Personal building choice · Unverified · This browser only') }}</small>
    <button v-if="saved" @click="verify(saved, false)">{{ tr('Open saved building') }} {{ saved }}</button>
    <small v-else-if="raw !== null">{{ tr('Listing or dataset changed, or the choice is unreadable. Review the building again.') }}</small>
    <button v-if="raw !== null" @click="remove">{{ tr('Remove saved building') }}</button>
    <button v-if="building && building.version === offer.resolution?.version && building.building_id !== saved"
      @click="verify(building.building_id, true)">{{ raw !== null ? tr('Replace with this building') : tr('Save this building') }}</button>
    <small v-if="status" role="status">{{ tr(status) }}</small>
  </div>
</template>

<style scoped>
.choice { display: grid; gap: 6px; }
button { text-align: left; color: var(--color-accent); }
</style>
