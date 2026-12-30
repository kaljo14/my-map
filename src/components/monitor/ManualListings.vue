<script setup lang="ts">
import { retailPreview } from '@/retailPreview'
import { tr } from '@/language'
import { ref } from 'vue'
import MapLoader from '@/components/ui/MapLoader.vue'
import api, { type RetailListing } from '@/api/retailListings'
import { sofiaDate } from '@/api/adresLocations'
import { inPeriod } from '@/api/monitor'
import { visibleRetailListing } from '@/composables/retailScope'
const props = defineProps<{ period: string; now: number; start: string; end: string }>()
defineEmits<{ saveSite: [listing: RetailListing] }>()
const rows = ref<RetailListing[]>()
const error = ref(false)
const loading = ref(false)
const stamp = (o: RetailListing) => o.updated_at || o.created_at
const recent = (o: RetailListing) =>
  !!stamp(o) && inPeriod(stamp(o)!, props.period, props.now, props.start, props.end)
async function load() {
  if (loading.value) return
  loading.value = true
  try {
    rows.value = (await api.getListings()).filter(item => visibleRetailListing(item))
      .sort((a, b) => (stamp(b) || '').localeCompare(stamp(a) || ''))
    error.value = false
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}
function open(event: Event) {
  if ((event.currentTarget as HTMLDetailsElement).open && !rows.value) void load()
}
</script>
<template>
  <section>
    <details @toggle="open">
      <summary>{{ tr('Manual retail') }}<span v-if="rows"> · {{ rows.filter(recent).length }} {{ tr('added or edited') }}</span></summary>
      <MapLoader v-if="loading" variant="inline" :label="$t('loading.manualListings')" />
      <p v-else-if="error">{{ tr('Manual records unavailable.') }} <button @click="load">{{ tr('Retry') }}</button></p>
      <template v-else-if="rows">
        <p>{{ rows.length }} {{ tr('total · Latest edit only') }}</p>
        <div class="source" v-for="o in rows" :key="o.id">
          <b>{{ o.title }}</b>
          <small>{{ o.address }} · {{ stamp(o) ? sofiaDate(stamp(o)!) : tr('Date unknown') }}</small>
          <button v-if="retailPreview" type="button" @click="$emit('saveSite', o)">{{ tr('Save as site') }}</button>
        </div>
      </template>
    </details>
  </section>
</template>
