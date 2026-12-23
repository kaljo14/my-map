<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { saleChoice, saleChoiceKey } from '@/api/saleChoice'
import { searchCadastre, type CadastralBuildingKey, type PropertyHit } from '@/api/cadastre'
import type { AddressOffer } from '@/api/adresLocations'
import { userProfile } from '@/services/auth'

const props = defineProps<{ offer: AddressOffer; building?: CadastralBuildingKey }>()
const emit = defineEmits<{ open: [target: PropertyHit] }>()
const account = computed(() => userProfile.value?.id || userProfile.value?.email ||
  userProfile.value?.username || (import.meta.env.VITE_LOCAL_GUEST === true ? 'local-guest' : ''))
const storageKey = computed(() => account.value && saleChoiceKey(account.value, props.offer))
const saved = ref<string>()
const status = ref('')
let lookup: AbortController | undefined
const unavailable = 'Browser storage unavailable. Your choice could not be updated.'
watch([storageKey, () => props.offer.resolution?.version, () => props.offer.resolution?.fingerprint], ([id]) => {
  lookup?.abort()
  saved.value = undefined
  status.value = ''
  if (!id) return
  try {
    const raw = localStorage.getItem(id)
    saved.value = saleChoice(props.offer, raw)
    if (raw && !saved.value) {
      localStorage.removeItem(id)
      status.value = 'Listing or dataset changed. Review the building again.'
    }
  } catch {
    status.value = unavailable
  }
}, { immediate: true })
onBeforeUnmount(() => lookup?.abort())

function remember(id?: string) {
  const match = props.offer.resolution!
  if (!storageKey.value) return
  lookup?.abort()
  try {
    if (id) {
      localStorage.setItem(storageKey.value, JSON.stringify({ id, version: match.version, fingerprint: match.fingerprint }))
    } else {
      localStorage.removeItem(storageKey.value)
    }
    saved.value = id
    status.value = id ? 'Building saved on this browser.' : 'Saved building removed.'
  } catch {
    status.value = unavailable
  }
}

async function reopen() {
  const id = saved.value
  if (!id) return
  lookup?.abort()
  const task = new AbortController()
  lookup = task
  status.value = 'Checking building…'
  try {
    const hits = await searchCadastre(props.offer.resolution!.version, id,
      AbortSignal.any([task.signal, AbortSignal.timeout(8000)]))
    if (task.signal.aborted) return
    const target = hits.find(h => h.building_id === id)
    if (!target) throw Error()
    status.value = ''
    emit('open', target)
  } catch {
    if (!task.signal.aborted) status.value = 'Building unavailable. Refresh the offer and try again.'
  }
}
</script>

<template>
  <div v-if="storageKey" class="choice">
    <small>Personal building choice · Unverified · This browser only</small>
    <template v-if="saved">
      <button @click="reopen">Open saved building {{ saved }}</button>
      <button @click="remember()">Remove saved building</button>
    </template>
    <button v-if="building && building.version === offer.resolution?.version && building.building_id !== saved"
      @click="remember(building.building_id)">{{ saved ? 'Replace with this building' : 'Save this building' }}</button>
    <small v-if="status" role="status">{{ status }}</small>
  </div>
</template>

<style scoped>
.choice { display: grid; gap: 6px; }
button { text-align: left; color: var(--color-accent); }
</style>
