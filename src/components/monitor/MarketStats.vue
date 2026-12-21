<script setup lang="ts">
import { computed } from 'vue'
import { portalName, sofiaDate } from '@/api/adresLocations'
import { type MarketPage } from '@/api/monitor'

const props = defineProps<{ market: MarketPage; sale: boolean }>()
defineEmits<{ day: [day: string]; district: [name: string] }>()

const days = computed(() => {
  const counts = { new: 0, withdrawn: 0, cut: 0, increase: 0 }
  const rows = new Map((props.market.scan_days ?? []).map(scan => [scan.day, { ...counts, ...scan }]))
  for (const { day, label, count } of props.market.daily ?? []) {
    const row = rows.get(day) ?? { ...counts, day, completed: 0, portals: 0, baselines: 0 }
    if (label === 'new' || label === 'withdrawn' || label === 'cut' || label === 'increase') row[label] += count
    rows.set(day, row)
  }
  return [...rows.values()].sort((a, b) => b.day.localeCompare(a.day))
})
const peak = computed(() => Math.max(1, ...days.value.map((d) => d.cut + d.increase)))
const scans = computed(() => props.market.scans)
const peakScan = computed(() => Math.max(1, ...scans.value.map((s) => s.total ?? 0)))
const districts = computed(() => props.market.districts ?? [])
const pricing = computed(() => props.market.pricing)
</script>
<template>
  <div class="columns">
    <section>
      <h2>Daily movement</h2>
      <p>Asking-price edits observed by scheduled scans. Initial inventory appears in the scan log.</p>
      <button class="stat" v-for="d in days" :key="d.day" @click="$emit('day', d.day)">
        <b>{{ d.day }}</b>
        <span v-if="d.cut || d.increase" class="bar" aria-hidden="true">
          <i :style="{ width: (100 * d.cut) / peak + '%' }"></i>
          <i :style="{ width: (100 * d.increase) / peak + '%' }"></i>
        </span>
        <span v-if="d.completed || d.new || d.withdrawn || d.cut || d.increase">
          {{ d.cut }} cuts · {{ d.increase }} rises · {{ d.new }} first seen · {{ d.withdrawn }} withdrawn
          <template v-if="d.completed"> · {{ d.completed }} scans across {{ d.portals }} portals</template>
          <template v-if="d.baselines"> · {{ d.baselines }} initial</template>
        </span>
        <span v-else>No completed scans</span>
      </button>
      <p v-if="!days.length">No recorded changes in this period.</p>
      <details>
        <summary>Recent portal scans ({{ scans.length }})</summary>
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
        Middle 50% · €{{ pricing?.low ?? '—' }} – €{{ pricing?.high ?? '—' }} per m² ({{ pricing?.priced ?? 0 }}
        priced)
      </div>
      <div class="scan">
        Median observed span · {{ pricing?.span ?? '—' }} days ({{ pricing?.offers ?? 0 }} offers)
        <p>First to last live observation, including gaps. Actual listing dates may differ.</p>
      </div>
      <button class="stat" v-for="d in districts" :key="d.name" @click="$emit('district', d.name)">
        <b>{{ d.name }}</b> · {{ d.count }} active
        <span style="float: right">{{ d.median ?? '—' }} ({{ d.n }} priced)</span>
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
