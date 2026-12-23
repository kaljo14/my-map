<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { fetchMarketPage, type MarketPage } from '@/api/monitor'

const props = defineProps<{
  district: string
  kind: string
  version?: string
}>()
const rows = ref<MarketPage['benchmarks']>()
const index = ref(0)
const retry = ref(0)
const failed = ref(false)
const row = computed(() => rows.value?.[index.value])
const euro = (n: number) => '€' + n.toLocaleString('en-GB')
const difference = computed(() => {
  const b = row.value
  if (!b?.median || !b.city_median) return ''
  const pct = Math.round((b.median / b.city_median - 1) * 100)
  return pct
    ? Math.abs(pct) + '% ' + (pct > 0 ? 'above' : 'below') + ' Sofia'
    : 'In line with Sofia'
})
watch(
  [() => props.district, () => props.kind, () => props.version, retry],
  async (_, __, cleanup) => {
    const controller = new AbortController()
    cleanup(() => controller.abort())
    rows.value = undefined
    failed.value = false
    index.value = 0
    try {
      const params = new URLSearchParams({
        district: props.district,
        type: props.kind,
      })
      const data = await fetchMarketPage(
        true,
        'neighborhood',
        params,
        AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      )
      if (!controller.signal.aborted) rows.value = data.benchmarks ?? []
    } catch {
      if (!controller.signal.aborted) failed.value = true
    }
  },
  { immediate: true },
)
</script>
<template>
  <section class="benchmark" aria-live="polite">
    <strong>{{ district }} · Asking prices</strong>
    <button v-if="failed" @click="retry++">
      Comparison unavailable · Retry
    </button>
    <span v-else-if="!rows">Comparing with Sofia…</span>
    <span v-else-if="!row"
      >No eligible home prices. Try another property type.</span
    >
    <template v-else>
      <select v-model="index" aria-label="Compare home type and VAT">
        <option v-for="(b, i) in rows" :key="i" :value="i">
          {{ b.category }} · VAT {{ b.terms }} ({{ b.n }})
        </option>
      </select>
      <template v-if="row.median && row.city_median">
        <b>{{ euro(row.median) }}/m² · {{ difference }}</b>
        <span>Middle 50% {{ euro(row.low!) }}–{{ euro(row.high!) }}/m²</span>
        <span
          >Sofia median {{ euro(row.city_median) }}/m² ·
          {{ row.city_n }} offers</span
        >
      </template>
      <span v-else>Too few listings for a median. At least 10 required.</span>
      <small
        >{{ row.n }} local offers · {{ row.portals }}
        {{ row.portals === 1 ? 'portal' : 'portals' }} · Latest
        {{
          new Date(row.latest).toLocaleDateString('en-GB', {
            timeZone: 'Europe/Sofia',
          })
        }}</small
      >
      <small v-if="row.category === 'Houses'">Includes villas and individual house floors. Check the land and floor area separately.</small>
      <small
        >All portals and sizes, fixed asking prices only. Size and condition can
        affect the gap. Final sale prices are unknown.</small
      >
    </template>
  </section>
</template>
<style scoped>
.benchmark {
  display: grid;
  gap: 5px;
  background: #222124;
  color: #efece8;
  border: 1px solid #474144;
  border-radius: 10px;
  padding: 12px;
  margin: 8px 0;
  font-size: 13px;
  line-height: 1.45;
}
.benchmark b {
  color: #ffb194;
  font-size: 15px;
}
.benchmark small {
  color: #ccc4bf;
}
.benchmark select {
  width: 100%;
  min-width: 0;
  background: #121214;
  color: inherit;
  border-radius: 6px;
  padding: 7px;
}
</style>
