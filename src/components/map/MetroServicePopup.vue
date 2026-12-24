<script setup lang="ts">
import { lang, tr } from '@/language'
import { stationName } from '@/data/metro/stationNames'
import { serviceLabel } from '@/composables/metroService'
import type { MetroDetail } from '@/composables/metroPopup'

defineProps<{ detail: MetroDetail }>()
</script>

<template>
  <Teleport :to="detail.target">
    <article class="metro-info">
      <header v-if="detail.station">
        <small>{{ tr('Metro station') }}</small>
        <strong>{{ stationName(detail.station.name, lang) }}</strong>
        <span v-if="lang === 'en' && stationName(detail.station.name, 'bg') !== stationName(detail.station.name, 'en')"
          lang="bg">{{ stationName(detail.station.name, 'bg') }}</span>
      </header>
      <header v-else>
        <strong>{{ tr(detail.routes.length > 1 ? 'Metro Lines' : 'Metro line') }}</strong>
      </header>
      <div v-for="route in detail.routes" :key="route.line" class="route">
        <b :class="route.line">{{ route.line }}</b>
        <div>
          <div v-if="route.start && route.end">{{ stationName(route.start, lang) }} ↔ {{ stationName(route.end, lang) }}</div>
          <small v-if="!detail.station || !route.start || !route.end">{{ route.count }} {{ tr('stations') }}</small>
        </div>
      </div>
      <footer>
        <span v-if="detail.station">{{ tr('Station ID') }} {{ detail.station.id }}</span>
        <span>{{ serviceLabel }}</span>
      </footer>
    </article>
  </Teleport>
</template>

<style>
/* The app defaults to light foreground text. MapLibre cards have a white surface. */
.maplibregl-popup.metro-service-popup { z-index: 12 !important; }
.metro-service-popup .maplibregl-popup-content {
  color-scheme: light;
  color: #172033;
  background: #fff;
  padding: 14px 16px;
  border-radius: 12px;
  box-shadow: 0 4px 20px #0e1e3633;
}
.metro-service-popup .maplibregl-popup-close-button {
  color: #354156;
  font: 22px/1 system-ui, sans-serif;
  width: 36px;
  height: 36px;
  padding: 0;
}
</style>

<style scoped>
.metro-info {
  font: 14px/1.4 system-ui, sans-serif;
  overflow-wrap: anywhere;
  max-height: min(390px, 52dvh);
  overflow-y: auto;
}
header { padding-right: 20px; }
strong { display: block; font-size: 18px; line-height: 1.25; }
small, header span, footer { font-size: 12px; color: #505e72; }
.route { display: flex; align-items: center; gap: 9px; margin-top: 10px; }
b { flex: none; white-space: nowrap; padding: 3px 7px; color: white; border-radius: 6px; font-size: 13px; }
.M1 { background: #c52522; }
.M2 { background: #0054a6; }
.M3 { background: #00733a; }
.M4 { color: #352b00; background: #ffd700; }
footer {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  border-top: 1px solid #dbe1ea;
  margin-top: 12px;
  padding-top: 8px;
}
</style>
