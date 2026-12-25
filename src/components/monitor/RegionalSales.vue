<script setup lang="ts">
import { ref, onScopeDispose } from 'vue'
import OfferEvidence from './OfferEvidence.vue'
import { tr } from '@/language'
import AppSelect from '@/components/ui/AppSelect.vue'
import OfferPhoto from '@/components/OfferPhoto.vue'
import { addressLink, areaLabel, category, portalName, rentLabel } from '@/api/adresLocations'
import { key } from '@/api/monitor'
import { useRegionalSales } from './useRegionalSales'

const now = ref(Date.now())
const clock = setInterval(() => { now.value = Date.now() }, 60000)
onScopeDispose(() => clearInterval(clock))
const { type, settlement, settlements, page, loading, failed, facetsFailed, loadMore, refresh } = useRegionalSales()
</script>

<template>
  <div class="regional">
    <div class="options">
      <AppSelect v-model="type" :aria-label="tr('Regional property type')"
        :options="[
          { value: '', label: 'Houses and land' },
          { value: 'Houses', label: 'Houses' },
          { value: 'Land', label: 'Land' },
        ]" />
      <AppSelect v-model="settlement" :aria-label="tr('Settlement')"
        :options="[{ value: '', label: 'All settlements' }, ...settlements.map(a => ({ value: a.neighborhood, label: a.neighborhood + ' (' + a.count + ')' }))]" />
    </div>
    <small>{{ tr('These filters apply only to Sofia Oblast listings.') }}</small>
    <p v-if="facetsFailed" role="status">{{ tr('Settlements unavailable.') }} <button @click="refresh">{{ tr('Retry') }}</button></p>
    <div class="list">
      <article v-for="offer in page?.offers" :key="key(offer)">
        <OfferPhoto :offer="offer" sale oblast thumbnail interactive />
        <b>{{ offer.neighborhood || tr('Sofia Oblast') }} · {{ rentLabel(offer, true) }}</b>
        <div>{{ tr(category(offer)) }} <template v-if="areaLabel(offer)">· {{ areaLabel(offer) }}</template></div>
        <OfferEvidence v-if="page" :offer="offer" :market="page" sale oblast :now="now" />
        <a v-if="addressLink(offer.url, true)" :href="addressLink(offer.url, true)"
          target="_blank" rel="noopener noreferrer">{{ tr('View on') }} {{ portalName(offer.source) }} ↗</a>
        <small v-else>{{ portalName(offer.source) }} #{{ offer.offer_id }}</small>
      </article>
    </div>
    <p v-if="loading" role="status">{{ tr('Loading listings…') }}</p>
    <p v-else-if="failed" role="alert">{{ tr('Could not load listings.') }} <button @click="page ? loadMore() : refresh()">{{ tr('Retry') }}</button></p>
    <button v-else-if="page?.next_offer" @click="loadMore">{{ tr('Show more') }}</button>
    <p v-else-if="!page?.offers.length" role="status">{{ tr('No active listings for this selection.') }}</p>
  </div>
</template>

<style scoped>
.regional { display: grid; gap: 10px; font-size: 14px; }
.options { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); }
.options .app-select { min-width: 0; width: 100%; }
.list { max-height: 55vh; overflow-y: auto; }
article { display: flow-root; padding: 12px 0; border-top: 1px solid var(--line); line-height: 1.65; }
a { color: var(--accent); }
</style>
