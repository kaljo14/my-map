<script setup lang="ts">
import { computed } from 'vue'
import { portalName, sofiaDate, type AddressOffer } from '@/api/adresLocations'
import { dailyMovement, type Scan, type Event } from '@/api/monitor'
const props = defineProps<{ events: Event[]; scans: Scan[]; offers: AddressOffer[]; sale: boolean }>()
defineEmits<{ day: [day: string]; district: [name: string] }>()
const days = computed(() => dailyMovement(props.events, props.scans))
const peak = computed(() => Math.max(1, ...days.value.map((d) => d.cut + d.increase)))
const districts = computed(() => {
  const groups = new Map<string, AddressOffer[]>()
  for (const o of props.offers) {
    const name = o.neighborhood
    if (!name) continue
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(o)
  }
  return [...groups]
    .map(([name, group]) => {
      const values = group
        .flatMap((o) => (o.price_per_sqm != null ? [o.price_per_sqm] : []))
        .sort((a, b) => a - b)
      const n = values.length
      const median = n
        ? ((values[Math.floor(n / 2)]! + values[Math.floor((n - 1) / 2)]!) / 2).toFixed(2)
        : '—'
      return { name, count: group.length, median, n }
    })
    .sort((a, b) => b.count - a.count)
})
const prices = computed(() =>
  props.offers.flatMap((o) => (o.price_per_sqm == null ? [] : [o.price_per_sqm])).sort((a, b) => a - b),
)
const spans = computed(() =>
  props.offers
    .flatMap((o) => {
      const first = o.history?.filter((p) => !p.baseline).slice(-1)[0]
      if (!o.scraped_at || !first) return []
      return [Math.max(0, Math.floor((Date.parse(o.scraped_at) - Date.parse(first.observed_at)) / 86400000))]
    })
    .sort((a, b) => a - b),
)
function quantile(values: number[], q: number) {
  if (!values.length) return '—'
  const idx = (values.length - 1) * q
  const lower = values[Math.floor(idx)]!
  return Number((lower + (idx % 1) * (values[Math.ceil(idx)]! - lower)).toFixed(2))
}
const peakScan = computed(() => Math.max(1, ...props.scans.map((s) => s.total ?? 0)))
</script>
<template>
  <div class="columns">
    <section>
      <h2>Daily movement</h2>
      <p>Asking-price edits observed by scheduled scans. Initial inventory appears in the scan log.</p>
      <button class="stat" v-for="d in days" :key="d.day" @click="$emit('day', d.day)">
        <b>{{ d.day }}</b>
        <span v-if="d.completed" class="bar" aria-hidden="true">
          <i :style="{ width: (100 * d.cut) / peak + '%' }"></i>
          <i :style="{ width: (100 * d.increase) / peak + '%' }"></i>
        </span>
        <span v-if="d.completed">
          {{ d.cut }} cuts · {{ d.increase }} rises · {{ d.new }} first seen · {{ d.withdrawn }} withdrawn
          · {{ d.completed }} scans across {{ d.sources.size }} portals
          <template v-if="d.baselines"> · {{ d.baselines }} initial</template>
        </span>
        <span v-else>No completed scans</span>
      </button>
      <p v-if="!days.length">No recorded changes in this period.</p>
      <details>
        <summary>Portal inventory by scan ({{ scans.length }})</summary>
        <p>
          Source totals before property filters. Only completed scans measure inventory. Missing dates have no
          observations.
        </p>
        <p v-if="!scans.length">No scans in this period.</p>
        <div class="scanlog">
          <div v-for="(s, i) in scans" :key="i" class="scan">
            <b>{{ portalName(s.source) }}</b> · {{ sofiaDate(s.at) }}
            <template v-if="s.status === 'complete' && s.total != null">
              <span class="bar"><i :style="{ width: (100 * s.total) / peakScan + '%' }"></i></span>
              {{ s.total }} observed · {{ s.unplaced ?? '—' }} without pins
              <template v-if="s.baseline"> · Initial inventory</template>
            </template>
            <b v-else> · {{ s.status }}</b>
          </div>
        </div>
      </details>
    </section>
    <section>
      <h2>Current asking prices</h2>
      <p>
        Median €/m²{{ sale ? '' : ' per month' }} · excludes ranges, starting prices and unknown areas. VAT
        terms may differ.
      </p>
      <div class="scan">
        Middle 50% · €{{ quantile(prices, 0.25) }} – €{{ quantile(prices, 0.75) }} per m² ({{ prices.length }}
        priced)
      </div>
      <div class="scan">
        Median observed span · {{ quantile(spans, 0.5) }} days ({{ spans.length }} offers)
        <p>First to last live observation, including gaps. Actual listing dates may differ.</p>
      </div>
      <button class="stat" v-for="d in districts" :key="d.name" @click="$emit('district', d.name)">
        <b>{{ d.name }}</b> · {{ d.count }} active
        <span style="float: right">{{ d.median }} ({{ d.n }} priced)</span>
      </button>
    </section>
  </div>
</template>
<style scoped>
details {
  margin-top: 16px;
}
.scanlog {
  max-height: 450px;
  overflow: auto;
}
.scan {
  margin: 8px 0;
  padding: 10px;
  background: var(--color-bg-elevated);
  border-radius: 8px;
  font-size: 13px;
}
.stat {
  width: 100%;
  text-align: left;
  margin-top: 8px;
}
.bar {
  display: flex;
  height: 7px;
  margin: 6px 0;
  background: var(--line);
}
i {
  background: var(--accent);
}
i + i {
  background: #f7988f;
}
</style>
