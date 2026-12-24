<script setup lang="ts">
import { tr } from '@/language'
import { sofiaDate } from '@/api/adresLocations'
import { changeLabel, eventType, labels, snapshotPrice, type Event } from '@/api/monitor'
defineProps<{ event: Event; sale: boolean }>()
</script>

<template>
  <section class="price-event" :data-kind="eventType(event)">
    <time :datetime="event.at">{{ sofiaDate(event.at) }} {{ tr('· Sofia') }}</time>
    <strong>{{ tr(labels[eventType(event)]) }} {{ changeLabel(event) }}</strong>
    <span>{{ snapshotPrice(event.before, sale, '—') }} → {{ snapshotPrice(event.after, sale) }}</span>
  </section>
</template>

<style scoped>
.price-event { display: grid; gap: 2px; margin: 6px 0; }
time { font-size: .92em; opacity: .85; }
[data-kind=cut] strong { color: #7ddfb3; }
[data-kind=increase] strong { color: #ffb194; }
</style>
