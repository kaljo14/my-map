<script setup lang="ts">
import { computed } from 'vue'
import { regionalLocale, tr } from '@/language'
import { portalName } from '@/api/adresLocations'
import { actions, type FollowUp } from './useFollowUps'
import { typeLabel } from './offerEvidence'

defineProps<{ queue: FollowUp[]; today: string; canOpen: boolean }>()
defineEmits<{ open: [id: string]; finish: [id: string] }>()
const date = computed(() => new Intl.DateTimeFormat(regionalLocale.value, {
  dateStyle: 'medium', timeZone: 'Europe/Sofia',
}))
</script>

<template>
  <section class="follow-ups strip">
    <h2>{{ tr('Follow-ups') }} · {{ queue.length }}</h2>
    <small>{{ queue.length ? tr('This browser only. Includes listings outside the current filters. Dates use Sofia time.') :
      tr('Open a listing to schedule a call, check details or plan a visit.') }}</small>
    <div v-for="item in queue" :key="item.id" class="task">
      <button class="open-task" :disabled="!canOpen" @click="$emit('open', item.id)">
        <b>{{ tr(actions.find(a => a.value === item.action)!.label) }}</b>
        <span>{{ typeLabel(item.type) }} · {{ item.district || tr('Sofia') }} · {{ portalName(item.source) }} #{{ item.id.split(':')[1] }}</span>
      </button>
      <time :datetime="item.due" :class="{ bad: item.due <= today }">
        <b v-if="item.due <= today">{{ item.due < today ? tr('Overdue') : tr('Due today') }} · </b>
        {{ date.format(Date.parse(item.due)) }}
      </time>
      <button @click="$emit('finish', item.id)">{{ tr('Mark done') }}</button>
    </div>
  </section>
</template>

<style scoped>
.task { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding-top: 12px; }
.open-task { display: grid; gap: 4px; text-align: left; flex: 1 1 280px; overflow-wrap: anywhere; }
.open-task span { font-weight: 400; }
time { font-size: 13px; }
</style>
