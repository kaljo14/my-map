<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import api, { type RetailListing } from '@/api/retailListings'
import { sofiaDate } from '@/api/adresLocations'
import { inPeriod } from '@/api/monitor'
const props = defineProps<{ period: string; now: number; previous: number; start: string; end: string }>()
const rows = ref<RetailListing[]>()
const error = ref(false)
const stamp = (o: RetailListing) => o.updated_at || o.created_at
const recent = (o: RetailListing) =>
  !!stamp(o) && inPeriod(stamp(o)!, props.period, props.now, props.previous, props.start, props.end)
async function load() {
  try {
    rows.value = (await api.getListings()).sort((a, b) => (stamp(b) || '').localeCompare(stamp(a) || ''))
    error.value = false
  } catch {
    error.value = true
  }
}
onMounted(load)
watch(() => props.now, load)
</script>
<template>
  <section>
    <div class="heading">
      <h2>Manual retail</h2>
      <RouterLink to="/map">Map layers ↗</RouterLink>
    </div>
    <p v-if="error">Manual records unavailable. <button @click="load">Retry</button></p>
    <details v-else-if="rows">
      <summary>{{ rows.filter(recent).length }} added or edited in period · {{ rows.length }} total</summary>
      <p>Latest edit only. Separate from portal filters and totals.</p>
      <div class="source" v-for="o in rows" :key="o.id">
        <b>{{ o.title }}</b
        ><small>{{ o.address }} · {{ stamp(o) ? sofiaDate(stamp(o)!) : 'Date unknown' }}</small>
      </div>
    </details>
  </section>
</template>
