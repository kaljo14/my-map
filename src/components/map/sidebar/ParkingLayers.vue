<script setup lang="ts">
import { lang, tr } from '@/language'
import { useLayerStore } from '@/stores/layerStore'
import { colors, plans, parkingDate, sources } from '@/data/parking/zones'
import ToggleRow from '@/components/ui/ToggleRow.vue'

const parking = useLayerStore().parking
</script>

<template>
  <ToggleRow :label="tr('Parking Zones')" variant="sidebar" :model-value="parking.showParkingZones"
    @toggle="parking.toggleParkingZones()">
    <template #icon><span class="material-symbols-outlined">local_parking</span></template>
  </ToggleRow>
  <p v-if="parking.showParkingZones && !parking.showGreenZone && !parking.showBlueZone" role="status">
    {{ lang==='bg'?'Изберете цвят, за да видите зоните.':'Choose a color to show parking zones.' }}
  </p>
  <div v-if="parking.showParkingZones" class="current">
    <button :aria-pressed="parking.showBlueZone" @click="parking.toggleBlueZone()">
      <i :style="{ background: colors.blue }"></i>{{ tr('Blue Zone') }}
    </button>
    <button :aria-pressed="parking.showGreenZone" @click="parking.toggleGreenZone()">
      <i :style="{ background: colors.green }"></i>{{ tr('Green Zone') }}
    </button>
  </div>
  <ToggleRow :label="tr('Parking plans')" variant="sidebar" :model-value="parking.showParkingPlans"
    @toggle="parking.toggleParkingPlans()">
    <template #icon><span class="material-symbols-outlined">calendar_month</span></template>
  </ToggleRow>
  <p v-if="parking.failed" role="alert">{{ tr('Parking map unavailable. Toggle to retry.') }}</p>
  <section v-if="parking.showParkingPlans" class="parking-plans">
    <strong>{{ tr('On hold · No confirmed start') }}</strong>
    <p>{{ tr('Stripes and dashes show planned changes. Select an area to zoom in.') }}</p>
    <div class="heading">
      <span>{{ tr('Original deadlines') }}</span>
      <button :aria-pressed="parking.plan === 'all'" :disabled="!parking.ready"
        @click="parking.focus('all')">{{ tr('All changes') }}</button>
    </div>
    <button v-for="(phase, id) in plans" :key="id" class="phase" :aria-pressed="parking.plan === id"
      :disabled="!parking.ready" @click="parking.focus(id)">
      <i :style="{ background: colors[phase.zone] }"></i>
      <span>{{ phase[lang] }}</span>
      <time :datetime="phase.deadline">{{ parkingDate(phase.deadline, lang) }}</time>
    </button>
    <footer>
      <a :href="sources.schedule" target="_blank" rel="noopener noreferrer">{{ tr('Decision 883') }} ↗</a>
      <a :href="sources.court" target="_blank" rel="noopener noreferrer">{{ tr('Court order') }} ↗</a>
    </footer>
  </section>
</template>

<style scoped>
.current, .heading, footer, button { display: flex; align-items: center; gap: 7px; }
.current { padding: 4px 10px 8px; flex-wrap: wrap; }
.parking-plans, p[role=alert] {
  margin: 4px 6px 12px;
  padding: 12px;
  border-radius: 12px;
  background: #ffffff07;
  border: 1px solid #ffffff19;
  color: #ecebf0;
  font-size: 13px;
  line-height: 1.4;
}
strong, a { color: #ffbc98; }
p { color: #c4c6ce; margin: 5px 0 10px; }
.heading, footer { justify-content: space-between; font-size: 12px; }
.heading { border-bottom: 1px solid #ffffff20; padding-bottom: 5px; margin-bottom: 4px; }
button {
  background: transparent;
  color: #f0eef2;
  cursor: pointer;
  padding: 7px;
  font-size: 13px;
  text-align: left;
  border: 1px solid transparent;
  border-radius: 8px;
}
.current button { border-color: #ffffff35; color: #b6b7c1; }
.current button[aria-pressed=false] i { opacity: .35; }
i { width: 11px; height: 11px; border: 1px solid #ffffff75; border-radius: 3px; flex: none; }
button:hover { background: #ffffff10; }
button[aria-pressed=true] { border-color: #ffbc9890; color: white; background: #ffbc9814; }
.phase { width: 100%; }
time { white-space: nowrap; margin-left: auto; font-size: 12px; color: #dedce6; }
footer { margin-top: 8px; flex-wrap: wrap; }
@media (pointer: coarse), (max-width: 767px) { button { min-height: 44px; } }
</style>
