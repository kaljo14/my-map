<script setup lang="ts">
import { regionalLocale, tr } from '@/language'
import type { SnapshotFields } from '@/api/analytics'

defineProps<{ row?: SnapshotFields & { day?: string }; showDay?: boolean }>()
const messages = {
  missing: 'At least one selected portal has no completed scan.',
  sparse: 'The scan lacks a complete set of listings.',
  scope: 'Collection coverage changed.',
  unsupported: 'Snapshot history does not support these filters.',
  unavailable: 'Snapshot unavailable.',
  failed: 'Snapshot request failed.',
  loading: 'Loading portal snapshots…',
}
</script>

<template>
  <small v-if="row" class="snapshot-note">
    <template v-if="showDay && row.day">{{ row.day }} · </template>
    <template v-if="row.snapshot === 'observed'">
      {{ tr('Observed') }}
      <template v-if="row.observed_at">
        · {{ tr('Latest scan') }}
        <time :datetime="row.observed_at" :title="row.observed_at">{{ row.observed_at.slice(11, 16) }}</time> {{ tr('Sofia') }}
      </template>
      <template v-if="row.n != null">
        · {{ row.n.toLocaleString(regionalLocale) }} {{ tr('priced') }}
        <template v-if="row.n > 0 && row.n < 10"> {{ tr('· Small sample') }}</template>
      </template>
      <template v-if="row.reused != null"> · {{ tr('Unchanged records reused') }} {{ row.reused.toLocaleString(regionalLocale) }}</template>
    </template>
    <template v-else>{{ tr(messages[row.snapshot]) }}</template>
  </small>
</template>

<style scoped>
.snapshot-note { color: var(--color-muted-light); font-size: 12px; line-height: 1.5; }
</style>
