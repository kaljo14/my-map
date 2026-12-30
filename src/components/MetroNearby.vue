<script setup lang="ts">
import { businessSelector } from '@/businessSelector'
import { computed, ref, shallowRef } from 'vue'
import { lang, tr } from '@/language'
import type { AddressOffer } from '@/api/adresLocations'
import type { Location } from '@/composables/buildingPicker'
import { nearest, origin } from '@/composables/metroProximity'
import { groupStops, loadService, service, serviceLabel } from '@/composables/metroService'

const props = defineProps<{ offer?: AddressOffer, pin?: Location }>()
const point = computed(() => origin(props.offer, props.pin))
const plans = shallowRef<typeof import('@/data/metro/projects')>()
const open = ref(false)
const failed = ref(false)
const operating = computed(() => open.value && point.value && service.value
  ? nearest(point.value, groupStops(service.value)) : undefined)
const future = computed(() => open.value && point.value && plans.value
  ? nearest(point.value, plans.value.plannedSites(lang.value)) : undefined)

async function toggle(e: Event) {
  open.value = (e.currentTarget as HTMLDetailsElement).open
  if (!open.value) return
  void loadService()
  failed.value = false
  try {
    plans.value ??= await import('@/data/metro/projects')
  } catch {
    failed.value = true
  }
}

function metres(m: number) {
  return (m < 100 ? '< 100' : '≈ ' + Math.round(m / 100) * 100) + ' ' + tr('m')
}
</script>

<template>
  <details v-if="point" class="metro-nearby" @toggle="toggle">
    <summary>{{ tr('Nearest metro stations') }}</summary>
    <template v-if="open">
      <section>
        <strong>{{ tr('Operating') }}</strong>
        <b v-if="operating">{{ metres(operating.metres) }}</b>
        <span v-if="operating">{{ operating.site.lines.join(' / ') }} · {{ operating.site.name }}</span>
        <small>{{ serviceLabel }}</small>
      </section>
      <section>
        <strong>{{ tr('Planned · all projects') }}</strong>
        <template v-if="future">
          <b>{{ metres(future.metres) }}</b>
          <span>{{ future.site.name }}</span>
          <small>{{ future.site.project }} · {{ future.site.status }} · {{ future.site.target ?? tr('No completion target') }}</small>
        </template>
        <small v-else>{{ failed ? tr('Metro plans unavailable. Toggle to retry.') : tr('Loading…') }}</small>
      </section>
      <small>{{ tr('Straight-line estimates from the pin. Planned locations and dates may change.') }}</small>
      <a :href="(businessSelector ? '/business' : '/map') + '?panel=layers&market=off&layers=MetroVector,MetroStops,MetroPlans&metroPeriod=all&lat=' + point.lat + '&lng=' + point.lng + '&zoom=12'"
         target="_blank" rel="noopener">{{ tr('View metro plans') }} ↗</a>
    </template>
  </details>
</template>

<style scoped>
.metro-nearby { margin: 8px 0; font-size: 13px; line-height: 1.45; }
summary, a { color: #ffbc98; cursor: pointer; display: flex; align-items: center; min-height: 34px; }
summary::before { content: '+'; margin-right: 7px; }
details[open] summary::before { content: '−'; }
summary::-webkit-details-marker { display: none; }
section { display: grid; grid-template-columns: 1fr auto; border-top: 1px solid #ffffff22; padding: 8px 0; }
span, small { grid-column: 1 / -1; overflow-wrap: anywhere; }
small { color: #c4c6ce; font-size: 12px; }
b { font-variant-numeric: tabular-nums; }
@media (pointer: coarse) { summary, a { min-height: 44px; } }
</style>
