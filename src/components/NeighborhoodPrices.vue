<script setup lang="ts">
import { businessSelector } from '@/businessSelector'
import { tr, regionalLocale } from '@/language'
import AppSelect from '@/components/ui/AppSelect.vue'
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
const euro = (n: number) => '€' + n.toLocaleString(regionalLocale.value)
const difference = computed(() => {
  const b = row.value
  if (!b?.median || !b.city_median) return ''
  const pct = Math.round((b.median / b.city_median - 1) * 100)
  return pct
    ? Math.abs(pct) + '% ' + (pct > 0 ? tr('above') : tr('below')) + tr(' Sofia')
    : tr('In line with Sofia')
})
watch(
  [() => props.district, () => props.kind, () => props.version, retry],
  async (_, __, cleanup) => {
    // This endpoint benchmarks homes only.
    if (businessSelector) return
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
  <section v-if="!businessSelector" class="benchmark" aria-live="polite">
    <strong>{{ district }} {{ tr('· Asking prices') }}</strong>
    <button v-if="failed" @click="retry++">
      {{ tr('Comparison unavailable · Retry') }}
    </button>
    <span v-else-if="!rows">{{ tr('Comparing with Sofia…') }}</span>
    <span v-else-if="!row"
      >{{ tr('No eligible home prices. Try another property type.') }}</span
    >
    <template v-else>
      <AppSelect v-model="index" :aria-label="tr('Compare home type and VAT')"
        :options="(rows ?? []).map((b, value) => ({ value, label: tr(b.category) + tr(' · VAT ') + tr(b.terms || 'unknown') + ' (' + b.n + ')' }))" />
      <template v-if="row.median && row.city_median">
        <b>{{ euro(row.median) }}{{ tr('/m² ·') }} {{ difference }}</b>
        <span>{{ tr('Middle 50%') }} {{ euro(row.low!) }}–{{ euro(row.high!) }}{{ tr('/m²') }}</span>
        <span
          >{{ tr('Sofia median') }} {{ euro(row.city_median) }}{{ tr('/m² ·') }}
          {{ row.city_n }} {{ tr('offers') }}</span
        >
      </template>
      <span v-else>{{ tr('Too few listings for a median. At least 10 required.') }}</span>
      <small
        >{{ row.n }} {{ tr('local offers ·') }} {{ row.portals }}
        {{ row.portals === 1 ? tr('portal') : tr('portals') }} {{ tr('· Latest') }}
        {{
          new Date(row.latest).toLocaleDateString(regionalLocale, {
            timeZone: 'Europe/Sofia',
          })
        }}</small
      >
      <small v-if="row.category === 'Houses'">{{ tr('Includes villas and individual house floors. Check the land and floor area separately.') }}</small>
      <small
        >{{ tr('All portals and sizes, fixed asking prices only. Size and condition can affect the gap. Final sale prices are unknown.') }}</small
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
.benchmark .app-select { width: 100%; }
</style>
