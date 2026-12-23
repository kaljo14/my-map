<script setup lang="ts">
import { computed, ref } from 'vue'
import type { MarketPage } from '@/api/monitor'

const props = defineProps<{ market: MarketPage; unit: string }>()
defineEmits<{ category: [name: string] }>()
const bins = computed(() => props.market.histogram ?? [])
const peak = computed(() => Math.max(1, ...bins.value.map(b => b.count)))
const selected = ref(0)
const bin = computed(() => bins.value[selected.value] ?? bins.value[0])
const percentiles = computed(() => {
  const p = props.market.pricing
  return [p?.p10, p?.low, p?.median, p?.high, p?.p90]
})
const format = (n: number | null | undefined) => n?.toLocaleString('en-GB', {maximumFractionDigits:2}) ?? '—'
const label = (b: typeof bins.value[number]) => `${format(b.low)} – ${format(b.high)} ${props.unit} · ${format(b.count)} listings`
</script>
<template>
  <section class="distribution">
    <h2>Asking price distribution · {{ unit }}</h2>
    <p>Latest active inventory · {{ format(market.pricing?.priced) }} fixed rates with a known area. VAT terms may differ.</p>
    <dl>
      <div v-for="(n, i) in percentiles" :key="i">
        <dt>{{ ['10th', '25th', 'Median', '75th', '90th'][i] }}</dt>
        <dd>{{ format(n) }}</dd>
      </div>
    </dl>
    <template v-if="bin">
      <div class="bins">
        <button v-for="(b, index) in bins" :key="index" :aria-label="label(b)" :title="label(b)"
          :aria-pressed="b === bin" @focus="selected = index" @mouseenter="selected = index" @click="selected = index">
          <span :style="{height: `${100 * b.count / peak}%`}" />
        </button>
      </div>
      <div class="scale"><span>{{ format(bins[0]?.low) }}</span><span>{{ format(bins.at(-1)?.high) }}</span></div>
      <output>{{ label(bin) }}</output>
    </template>
    <details v-if="market.vat?.length">
      <summary>Compare VAT terms</summary>
      <p v-for="v in market.vat" :key="v.terms">
        VAT {{ v.terms || 'unknown' }} · {{ format(v.count) }} active · {{ format(v.n) }} priced ·
        Median {{ format(v.median) }} {{ unit }} · Middle 50% {{ format(v.low) }} – {{ format(v.high) }}
      </p>
    </details>
    <details v-if="market.by_type?.length">
      <summary>Compare property types</summary>
      <button v-for="t in market.by_type" :key="t.category" class="category" @click="$emit('category', t.category)">
        {{ t.category }} · {{ format(t.count) }} active · {{ format(t.n) }} priced · Median {{ format(t.median) }} {{ unit }} ↗
      </button>
    </details>
    <template v-if="market.duration">
      <h3>Observed listing duration</h3>
      <dl>
        <div v-for="(n, i) in market.duration" :key="i">
          <dt>{{ ['Under 7 days', '7–29 days', '30–89 days', '90+ days'][i] }}</dt>
          <dd>{{ format(n) }}</dd>
        </div>
      </dl>
      <p>First to last live observation, including gaps. Recently added portals may have very short histories.</p>
    </template>
    <p v-if="market.lifecycle">
      {{ format(market.lifecycle.missing) }} of {{ format(market.lifecycle.active) }} active listings were missing from recent scans and have not yet been withdrawn.
    </p>
  </section>
</template>
<style scoped>
.distribution { border:1px solid var(--line); background:var(--panel); border-radius:12px; padding:16px; font-size:14px; }
h2 { font-size:18px; font-weight:650; }
p,.scale,dt { color:var(--color-muted-light); font-size:13px; margin:6px 0; }
dl { display:grid; grid-template-columns:repeat(auto-fit,minmax(85px,1fr)); gap:8px; margin:12px 0; }
dd { font-weight:650; font-size:18px; }
.bins { display:flex; height:130px; gap:3px; border-bottom:1px solid var(--line); }
.bins button { flex:1; min-width:0; height:100%; display:flex; align-items:flex-end; padding:0; background:transparent; border:none; cursor:pointer; }
.bins span { width:100%; border-radius:4px 4px 0 0; background:#94bdff; }
.bins button[aria-pressed=true] span { background:var(--accent); }
.scale { display:flex; justify-content:space-between; }
summary { cursor:pointer; padding:12px 0; color:var(--accent); }
.category { display:block; margin-bottom:6px; text-align:left; }
</style>
