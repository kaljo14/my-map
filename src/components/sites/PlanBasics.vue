<script setup lang="ts">
import { lang } from '@/language'
import { wording as w } from '@/composables/businessEvidence'
import {
  changeBusiness,
  profiles,
  validAmount,
  type Plan,
  type Profile,
} from './plan'
import { profileNote } from './decision'
const plan = defineModel<Plan>({ required: true })
function changeProfile(event: Event) {
  const profile = (event.target as HTMLSelectElement).value as Profile
  // A membership, a purchase and an appointment use different units.
  plan.value = changeBusiness(plan.value, profile)
}
</script>
<template>
  <div class="plan-controls">
    <label
      >{{ w('Business type', 'Вид дейност') }}
      <select :value="plan.profile" @change="changeProfile">
        <option v-for="(pair, id) of profiles" :key="id" :value="id">
          {{ pair[lang === 'bg' ? 1 : 0] }}
        </option>
      </select>
    </label>
    <label
      >{{ w('Key hour in Sofia', 'Важен час в София')
      }}<input type="time" v-model="plan.time"
    /></label>
    <label
      >{{
        w('Rent + fees limit (€ / month)', 'Лимит наем и такси (€ / месец)')
      }}
      <input
        v-model.trim="plan.budget"
        maxlength="12"
        inputmode="decimal"
        :aria-invalid="!validAmount(plan.budget, true)"
      />
    </label>
    <small v-if="!validAmount(plan.budget, true)" role="alert">{{
      w(
        'Use a positive limit or leave it blank.',
        'Въведете положителна сума или оставете празно.',
      )
    }}</small>
    <small>{{ profileNote(plan.profile) }}</small>
  </div>
</template>
<style scoped>
.plan-controls {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 165px), 1fr));
  gap: 7px 12px;
  align-items: end;
}
.plan-controls label {
  display: grid;
  gap: 5px;
  color: var(--color-muted-light);
  font-size: 13px;
  min-width: 0;
}
.plan-controls :is(input, select) {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  color: var(--color-text);
  background: #171513;
  border: 1px solid #554b43;
  border-radius: 8px;
  min-height: 40px;
  padding: 8px 10px;
  font: inherit;
  color-scheme: dark;
}
.plan-controls small {
  grid-column: 1/-1;
  color: var(--color-muted-light);
  font-size: 13px;
}
.plan-controls [role='alert'] {
  color: #ffb193;
}
</style>
