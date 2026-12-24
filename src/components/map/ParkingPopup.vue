<script setup lang="ts">
import { computed } from 'vue'
import { lang, tr, regionalLocale } from '@/language'
import type { ParkingDetail } from '@/composables/useParkingZones'
import {
  colors, currentRules, plans, proposedRules, parkingDate, holidayClosure, sources, zoneLabels, reviewed,
} from '@/data/parking/zones'

const props = defineProps<{ detail: ParkingDetail }>()
const area = computed(() => props.detail.area)
const current = computed(() => area.value.current && currentRules[area.value.current])
const plan = computed(() => area.value.plan && plans[area.value.plan])
const proposal = computed(() => plan.value && proposedRules[plan.value.zone])
const holiday = computed(() => holidayClosure(props.detail.opened))

function price(value: number) {
  return new Intl.NumberFormat(regionalLocale.value, { style: 'currency', currency: 'EUR' }).format(value)
}
</script>

<template>
  <Teleport :to="detail.target">
    <article class="parking-info">
      <header>
        <small v-if="area.plan === 'bankya'">{{ tr('Bankya · Weekend parking') }}</small>
        <small v-else-if="area.subzone">{{ tr(current ? 'Current subzone' : 'Planned subzone') }} {{ area.subzone }}</small>
        <small v-else>{{ tr('Parking Zones') }}</small>
        <h3>{{ area[lang] }}</h3>
      </header>
      <section v-if="current && area.current">
        <h4>
          <i :style="{ background: colors[area.current] }"></i>
          {{ tr('Current zone') }} · {{ tr(zoneLabels[area.current]) }}
        </h4>
        <a v-if="holiday" class="holiday" :href="sources.holidays" target="_blank" rel="noopener noreferrer">
          {{ tr('No charge today · Holiday closure') }} ↗
        </a>
        <div class="rates">
          <b>{{ price(current.price) }}{{ tr('/hour') }}</b>
          <span>{{ tr('Max') }} {{ current.limit }} {{ tr('h') }}</span>
          <span>SMS {{ current.sms }}</span>
        </div>
        <p>{{ tr(current.hours) }}</p>
      </section>
      <section v-if="plan && proposal" class="future">
        <h4><i :style="{ background: colors[plan.zone] }"></i>{{ tr('Planned') }} · {{ tr(zoneLabels[plan.zone]) }}</h4>
        <strong>{{ tr('On hold · No confirmed start') }}</strong>
        <p>{{ tr('Original deadline') }} · <time :datetime="plan.deadline">{{ parkingDate(plan.deadline, lang) }}</time></p>
        <p v-if="area.plan === 'serdika'">{{ tr('Deadline for Serdika district only.') }}</p>
        <p v-if="area.plan === 'bankya'">{{ tr('Selected streets and car parks only.') }}</p>
        <p>{{ tr('Proposed') }} · {{ price(proposal.price) }}{{ tr('/hour') }} · {{ tr('Max') }} {{ proposal.limit }} {{ tr('h') }}</p>
        <p>{{ tr(proposal.hours) }}</p>
      </section>
      <footer>
        <div>
          <a v-if="current" :href="sources.operator" target="_blank" rel="noopener noreferrer">{{ tr('Current rules') }} ↗</a>
          <a v-if="area.official" :href="area.official" target="_blank" rel="noopener noreferrer">{{ tr('Zone map') }} ↗</a>
          <a v-if="plan" :href="plan.zone === 'yellow' ? sources.weekend : sources.diagram"
            target="_blank" rel="noopener noreferrer">{{ tr('Plan map') }} ↗</a>
          <a v-if="plan" :href="sources.schedule" target="_blank" rel="noopener noreferrer">{{ tr('Decision 883') }} ↗</a>
          <a v-if="plan" :href="sources.court" target="_blank" rel="noopener noreferrer">{{ tr('Court order') }} ↗</a>
        </div>
        <small>{{ tr('Approximate boundaries. Check street signs.') }}<br>{{ tr('Last checked') }} {{ parkingDate(reviewed, lang) }}</small>
      </footer>
    </article>
  </Teleport>
</template>

<style>
.maplibregl-popup.parking-popup { z-index: 12 !important; }
.parking-popup .maplibregl-popup-content {
  color-scheme: light;
  color: #172033;
  background: #fff;
  padding: 14px;
  border-radius: 13px;
  box-shadow: 0 6px 26px #0e1e3633;
}
.parking-popup .maplibregl-popup-close-button {
  color: #354156;
  font: 22px/1 system-ui, sans-serif;
  width: 36px;
  height: 36px;
  padding: 0;
}
</style>

<style scoped>
.parking-info {
  width: min(292px, 88vw - 28px);
  font: 13px/1.35 system-ui, sans-serif;
  overflow-wrap: anywhere;
  max-height: min(460px, 100dvh - 220px);
  overflow-y: auto;
  overscroll-behavior: contain;
}
header { padding-right: 22px; }
small { color: #536177; font-size: 12px; }
h3 { margin: 2px 0 0; font-size: 18px; font-weight: 720; line-height: 1.2; }
section, footer { margin-top: 8px; border-top: 1px solid #dfe5ec; padding-top: 7px; }
h4, .rates, footer div { display: flex; align-items: center; gap: 4px 9px; flex-wrap: wrap; }
h4 { font-size: 14px; font-weight: 680; margin: 0 0 5px; }
i { width: 11px; height: 11px; border-radius: 3px; }
.rates { font-variant-numeric: tabular-nums; justify-content: space-between; }
p { color: #384960; margin: 3px 0 0; }
strong, .holiday {
  display: inline-block;
  color: #804106;
  background: #fff1d9;
  border-radius: 5px;
  padding: 3px 6px;
  margin-bottom: 3px;
  font-size: 12px;
}
a { color: #1256a2; font-weight: 570; text-decoration: underline; text-underline-offset: 2px; }
footer div { margin-bottom: 5px; font-size: 12px; }
</style>
