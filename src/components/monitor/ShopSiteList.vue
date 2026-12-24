<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { tr } from '@/language'
import { areaLabel, portalName, rentLabel, sofiaDate, type Portal } from '@/api/adresLocations'
import { siteMap, evidenceOptions, type ShopSite } from './shopSite'

const props = defineProps<{ sites: ShopSite[]; canOpen: boolean }>()
defineEmits<{ saveSite: [site: ShopSite]; open: [id: string]; remove: [id: string] }>()
const chosen = ref<string[]>([])
watch(() => props.sites, () => { chosen.value = [] })
const selected = computed(() => chosen.value.map(id => props.sites.find(s => s.id === id)!).filter(Boolean))
const url = computed(() => selected.value.length > 1 && siteMap(selected.value))
</script>
<template>
  <section v-if="sites.length" class="site-list">
    <h2>{{ tr('Saved shop locations') }}</h2>
    <p>{{ tr('Choose two to five pins. The map link includes their coordinates. Check that the adverts still match these locations.') }}</p>
    <div v-for="site in sites" :key="site.id" class="site-line">
      <label>
        <input v-model="chosen" :value="site.id" type="checkbox" :disabled="chosen.length >= 5 && !chosen.includes(site.id)" />
        <span>
          <strong><b v-if="chosen.includes(site.id)">{{ tr('Pin') }} {{ chosen.indexOf(site.id) + 1 }} · </b>{{ site.district || tr('Sofia') }} · {{ portalName(site.id.split(':')[0] as Portal) }} #{{ site.id.split(':')[1] }}</strong>
          <small v-if="site.asking">
            {{ tr('Asking terms when saved') }} · {{ rentLabel(site.asking) }}
            <template v-if="areaLabel(site.asking)"> · {{ areaLabel(site.asking) }}</template>
            {{ tr('· VAT') }} {{ tr(site.asking.vat || 'unknown') }}
          </small>
          <small>{{ tr(evidenceOptions.find(e => e.value === site.evidence)!.label) }} · {{ site.lat.toFixed(5) }}, {{ site.lng.toFixed(5) }} · {{ sofiaDate(site.savedAt) }}</small>
        </span>
      </label>
      <button @click="$emit('saveSite', site)">{{ tr('Save as site') }}</button>
      <button :disabled="!canOpen" @click="$emit('open',site.id)">{{ tr('View listing') }}</button>
      <button @click="$emit('remove',site.id)">{{ tr('Remove pin') }}</button>
    </div>
    <RouterLink v-if="url" :to="url" target="_blank" rel="noopener">{{ tr('Compare on map') }} · {{ chosen.length }} ↗</RouterLink>
  </section>
</template>
<style scoped>
.site-list { padding: 16px; border: 1px solid var(--line); border-radius: 12px; margin-bottom: 20px; }
.site-list h2 { margin: 0 0 6px; }
.site-line, .site-line label { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.site-line { border-top: 1px solid var(--line); margin-top: 10px; padding-top: 10px; }
.site-line label { flex: 1 1 320px; cursor: pointer; }
.site-line input { width: 18px; height: 18px; }
.site-line span { flex: 1; overflow-wrap: anywhere; }
.site-line strong { font-size: 14px; letter-spacing: normal; }
.site-line b { color: var(--accent); }
.site-line small { display: block; }
.site-list a { display: inline-block; margin-top: 12px; color: var(--accent); font-weight: 600; }
</style>
