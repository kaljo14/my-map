<script setup lang="ts">
import { tr } from '@/language'
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { key } from '@/api/monitor'
import { saleReviewDetail } from '@/api/saleChoice'
import type { AddressOffer } from '@/api/adresLocations'
import { getCadastralBuilding, type CadastralBuilding, type PropertyHit } from '@/api/cadastre'
import MapLoader from '@/components/ui/MapLoader.vue'
import RentalReview from './RentalReview.vue'

const props = defineProps<{ offer: AddressOffer; begin?: () => AbortController }>()
const emit = defineEmits<{ inspect: [offer: AddressOffer] }>()
const enabled = import.meta.env.VITE_CADASTRE_ENABLED === '1'
const open = ref(false)
const detail = shallowRef<AddressOffer>()
const building = shallowRef<CadastralBuilding>()
const error = ref('')
const loading = ref(false)
let request: AbortController | undefined

function reset() {
  request?.abort()
  loading.value = false
  error.value = ''
  building.value = undefined
  detail.value = undefined
}
onBeforeUnmount(reset)
watch([open, () => key(props.offer), () => props.offer.scraped_at], () => {
  reset()
  if (open.value) void load()
})

async function load() {
  reset()
  const task = props.begin?.() ?? new AbortController()
  task.signal.addEventListener('abort', () => { loading.value = false }, { once: true })
  request = task
  loading.value = true
  try {
    const ad = await saleReviewDetail(props.offer, AbortSignal.any([task.signal, AbortSignal.timeout(8000)]))
    if (task.signal.aborted) return
    if (!ad) throw Error()
    if (props.begin) emit('inspect', ad)
    else detail.value = ad
  } catch {
    if (!task.signal.aborted) error.value = tr('Building review unavailable. Refresh the listing and try again.')
  } finally {
    if (!task.signal.aborted) loading.value = false
  }
}

function beginChoice() {
  request?.abort()
  loading.value = false
  error.value = ''
  request = new AbortController()
  return request
}

async function inspect(target: PropertyHit) {
  request?.abort()
  const task = new AbortController()
  request = task
  error.value = ''
  building.value = undefined
  loading.value = true
  try {
    const id = { building_id: target.building_id, version: detail.value!.resolution!.version }
    const result = await getCadastralBuilding(id, AbortSignal.any([task.signal, AbortSignal.timeout(8000)]))
    if (result.building_id !== id.building_id || result.version !== id.version) throw Error()
    if (!task.signal.aborted) building.value = result
  } catch {
    if (!task.signal.aborted) error.value = tr('Building details unavailable. Try another building.')
  } finally {
    if (!task.signal.aborted) loading.value = false
  }
}
</script>

<template>
  <template v-if="enabled && offer.lifecycle === 'active'">
    <button v-if="begin" class="inspect" :disabled="loading" @click="load">{{ tr('Review possible buildings →') }}</button>
    <details v-else @toggle="open = ($event.target as HTMLDetailsElement).open">
      <summary>{{ tr('Review possible buildings') }}</summary>
      <RentalReview v-if="detail" :begin-choice="beginChoice" sale inline :offer="detail" :building="building" @open="inspect" />
      <p v-if="building">
        {{ building.address || building.building_id }} · {{ building.purpose || tr('Building') }}
        <template v-if="building.floors"> · {{ building.floors }} {{ tr('floors') }}</template>
        · {{ building.units.length }} {{ tr('registered units') }}
      </p>
    </details>
    <MapLoader v-if="loading" variant="inline" :label="$t('cadastre.loadingDetails')" />
    <p v-if="error" role="status">{{ error }} <button v-if="!begin" @click="load">{{ tr('Retry') }}</button></p>
  </template>
</template>

<style scoped>
summary, button { cursor: pointer; font-weight: 600; padding: 6px 0; }
.inspect { color: #ffad8b; }
</style>
