<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { regionalLocale, tr } from '@/language'
import { wording as w } from '@/composables/businessEvidence'
import {
  clone,
  criteria,
  recurring,
  type Seed,
  type SiteDocument,
  type SiteRow,
} from './site'
import { amount, newPlan, samePlan, validPlan, type Plan } from './plan'
import { economics, nextStep, questions, units } from './decision'
import { conflicts, observationDays } from './field'
import type { TradingSelection } from './tradingHours'
import { tradingDefaults } from './tradingSelection'
import PlanBasics from './PlanBasics.vue'
import RentTest from './RentTest.vue'

const TradingHours = defineAsyncComponent(() => import('./TradingHours.vue'))
const FieldComparison = defineAsyncComponent(
  () => import('./FieldComparison.vue'),
)
const ExpansionPanel = defineAsyncComponent(
  () => import('./ExpansionPanel.vue'),
)
const SiteComparison = defineAsyncComponent(
  () => import('./SiteComparison.vue'),
)

const props = defineProps<{
  rows: SiteRow[]
  portfolio: SiteRow[]
  saving: boolean
  example?: boolean
}>()
const emit = defineEmits<{
  close: []
  review: [id: string]
  scout: [seed: Seed]
  savePlan: [row: SiteRow, plan: Plan]
}>()
const panels = {
  overview: ['Overview', 'Преглед'],
  rent: ['Rent test', 'Наем'],
  hours: ['Trading hours', 'Работно време'],
  visits: ['Visits & access', 'Огледи и достъп'],
  expansion: ['Expansion', 'Разширяване'],
  report: ['500 m report', 'Доклад за 500 м'],
} as const
const panel = ref<keyof typeof panels>('overview')
const referenceId = ref(props.rows[0]!.id)
const reference = computed(
  () => props.rows.find((r) => r.id === referenceId.value) ?? props.rows[0]!,
)
const savedPlan = computed(() => reference.value.data.plan ?? newPlan())
const plan = ref(clone(savedPlan.value))
const changed = computed(() => !samePlan(plan.value, savedPlan.value))
watch(
  [savedPlan, () => reference.value.id],
  ([next, id], [previous, oldId]) => {
    // Keep the common inputs when swapping the baseline. Follow an edit to
    // the current site only when there are no unsaved comparison changes.
    if (id === oldId && samePlan(plan.value, previous)) plan.value = clone(next)
  },
)
const defaults = () => tradingDefaults(plan.value.profile, plan.value.time)
const trading = ref<TradingSelection>(defaults())
watch(
  () => plan.value.profile,
  () => {
    trading.value = defaults()
  },
)
watch(
  () => plan.value.time,
  () => {
    trading.value.time = defaults().time
  },
)
function scout(seed: Seed) {
  emit('scout', {
    ...seed,
    plan: { ...newPlan(plan.value.profile), time: plan.value.time },
  })
}
function number(value: number) {
  return value.toLocaleString(regionalLocale.value, {
    maximumFractionDigits: 2,
  })
}
function advertised(data: SiteDocument) {
  const areas = data.sources.flatMap(({ asking }) => {
    if (!asking?.area_sqm) return []
    const max = asking.area_max_sqm
    return [
      number(asking.area_sqm) +
        (max && max !== asking.area_sqm ? '–' + number(max) : ''),
    ]
  })
  return [...new Set(areas)].join(' / ')
}
const summaries = computed(() =>
  props.rows.map(({ id, data }) => {
    const result = economics(data, reference.value.data, plan.value)
    const field = data.field
    const alerts =
      field?.notices.filter(
        (n) => conflicts(n, field, observationDays(data)).active,
      ).length ?? 0
    const required = criteria.filter((c) => data.checks[c].required)
    const floor = amount(data.usableArea ?? '')
    const total = recurring(data.costs)
    return {
      id,
      data,
      result,
      alerts,
      total,
      floor,
      pending: required
        .filter((c) => data.checks[c].status === 'unknown')
        .map(tr),
      passed: required.filter((c) => data.checks[c].status === 'pass').length,
      required: required.length,
      advertised: advertised(data),
      questions: questions(data, result.vatMismatch),
      step: nextStep(data, result, alerts > 0),
    }
  }),
)
const copied = ref('')
const copyFailed = ref('')
async function copy(id: string, lines: string[]) {
  copied.value = copyFailed.value = ''
  try {
    await navigator.clipboard.writeText(lines.join('\n'))
    copied.value = id
  } catch {
    copyFailed.value = id
  }
}
</script>
<template>
  <div class="decision">
    <div class="decision-bar">
      <button @click="emit('close')" :disabled="saving">
        ← {{ w('Saved sites', 'Запазени обекти') }}
      </button>
      <a class="guide-link" :href="'/features#site-' + panel" target="_blank" rel="noopener noreferrer">
        {{ w('How this works', 'Как работи') }} ↗
      </a>
      <h2>{{ tr('Site comparison') }} · {{ rows.length }}</h2>
    </div>
    <p v-if="example" class="example">
      {{
        w(
          'Sample comparison · The sites, observations and costs are fictional. Map data is real. Nothing here is saved.',
          'Примерно сравнение · Обектите, наблюденията и разходите са измислени. Картографските данни са реални. Промените не се запазват.',
        )
      }}
    </p>
    <div class="tabs" role="group" :aria-label="tr('Site comparison')">
      <button
        v-for="(pair, id) of panels"
        :key="id"
        :aria-pressed="panel === id"
        @click="panel = id"
      >
        {{ w(pair[0], pair[1]) }}
      </button>
    </div>
    <div
      class="assumptions"
      v-show="panel === 'overview' || panel === 'rent' || panel === 'hours'"
    >
      <PlanBasics v-model="plan" />
      <div class="decision-bar">
        <label class="reference"
          >{{ w('Reference', 'База за сравнение') }}
          <select v-model="referenceId" :disabled="saving">
            <option v-for="r in rows" :key="r.id" :value="r.id">
              {{ r.data.name }}
            </option>
          </select>
        </label>
        <template v-if="changed">
          <button
            v-if="!example"
            :disabled="saving || !validPlan(plan)"
            @click="emit('savePlan', reference, clone(plan))"
          >
            {{
              w(
                'Save assumptions to reference',
                'Запази параметрите в базовия обект',
              )
            }}
          </button>
          <button :disabled="saving" @click="plan = clone(savedPlan)">
            {{
              example
                ? w('Reset example', 'Върни примера')
                : w('Reset to saved', 'Върни запазените')
            }}
          </button>
        </template>
      </div>
      <small v-if="!example">{{
        w(
          'One set of assumptions for all sites. Changes stay in this comparison until saved.',
          'Едни параметри за всички обекти. Промените остават само в това сравнение, докато ги запазите.',
        )
      }}</small>
      <small v-if="!validPlan(plan)" role="alert">{{
        w(
          'Check the limit and the inputs in Rent test.',
          'Проверете лимита и данните в Наем.',
        )
      }}</small>
    </div>
    <div v-if="panel === 'overview'" class="shortlist">
      <article v-for="(s, index) in summaries" :key="s.id" class="site-summary">
        <div>
          <small
            >{{ index + 1 }} ·
            {{
              s.data.location.point
                ? s.data.location.evidence === 'candidate'
                  ? tr('Possible location')
                  : w('Located', 'С локация')
                : tr('No pin')
            }}
            {{
              s.id === reference.id ? ' · ' + w('Reference', 'База') : ''
            }}</small
          >
          <h3>{{ s.data.name }}</h3>
          <div class="action" :class="s.step.tone">
            <b>{{ s.step.action }}</b> {{ s.step.reason }}
          </div>
          <button v-if="s.alerts" class="notice" @click="panel = 'visits'">
            {{ w('Date conflicts', 'Засичания на дати') }} · {{ s.alerts }} →
          </button>
        </div>
        <dl>
          <dt>{{ tr('Rent + extras') }} {{ tr('/mo') }}</dt>
          <dd>
            {{ s.total === null ? '—' : '€' + number(s.total) }} ·
            {{ tr('VAT') }} {{ tr(s.data.costs.vat) }}
          </dd>
          <dt v-if="s.total === null">
            {{ w('Rent / fees', 'Наем / такси') }}
          </dt>
          <dd v-if="s.total === null">
            {{ s.data.costs.rent ? '€' + s.data.costs.rent : '—' }} /
            {{ s.data.costs.extras ? '€' + s.data.costs.extras : '—' }}
          </dd>
          <dt>{{ w('Usable / listed m²', 'Полезна / обявена площ, м²') }}</dt>
          <dd>
            {{ s.floor ? number(s.floor) : '—' }} / {{ s.advertised || '—' }}
          </dd>
          <template v-if="s.floor && s.total !== null">
            <dt>{{ w('Per usable m² / mo', 'На полезен м² / месец') }}</dt>
            <dd>€{{ number(s.total / s.floor) }}</dd>
          </template>
          <dt>{{ w('Must-haves met', 'Изпълнени изисквания') }}</dt>
          <dd>
            {{
              s.required
                ? s.passed + ' / ' + s.required
                : w('None set', 'Не са зададени')
            }}
          </dd>
        </dl>
        <small v-if="s.pending.length"
          >{{ w('To check', 'За проверка') }} ·
          {{ s.pending.join(', ') }}</small
        >
        <button
          v-if="s.result.extra && s.result.extra.high > 0"
          class="premium"
          @click="panel = 'rent'"
        >
          +{{ number(s.result.extra.low)
          }}{{
            s.result.extra.low === s.result.extra.high
              ? ''
              : ' – ' + number(s.result.extra.high)
          }}
          {{ units(plan.profile) }} {{ w('needed', 'са нужни') }} →
        </button>
        <details v-if="s.questions.length">
          <summary>
            {{ w('Questions for the broker', 'Въпроси към брокера') }} ·
            {{ s.questions.length }}
          </summary>
          <ul>
            <li v-for="q in s.questions" :key="q">{{ q }}</li>
          </ul>
          <button @click="copy(s.id, s.questions)">
            {{
              s.id === copied
                ? w('Copied', 'Копирано')
                : w('Copy questions', 'Копирай въпросите')
            }}
          </button>
          <small v-if="s.id === copyFailed" role="alert">{{
            w(
              'Select the questions above to copy manually.',
              'Маркирайте въпросите по-горе и ги копирайте ръчно.',
            )
          }}</small>
        </details>
        <button
          v-if="!example"
          class="edit"
          :disabled="saving"
          @click="emit('review', s.id)"
        >
          {{ tr('Review site') }} →
        </button>
      </article>
    </div>
    <RentTest
      v-else-if="panel === 'rent'"
      v-model="plan"
      :rows="rows"
      :reference="reference"
    />
    <KeepAlive>
      <TradingHours
        v-if="panel === 'hours'"
        v-model:trading="trading"
        :rows="rows"
        :profile="plan.profile"
        :initial-time="plan.time"
      />
      <FieldComparison
        v-else-if="panel === 'visits'"
        :rows="rows"
        :trading="trading"
      />
      <ExpansionPanel
        v-else-if="panel === 'expansion'"
        :rows="rows"
        :portfolio="portfolio"
        :example="example"
        @scout="scout"
      />
      <SiteComparison v-else-if="panel === 'report'" :rows="rows" />
    </KeepAlive>
  </div>
</template>
<style scoped>
.guide-link {color:#ffb18e;font-size:14px}
.guide-link:hover {text-decoration:underline}
.decision {
  min-width: 0;
  overflow-wrap: anywhere;
}
.decision .example {
  padding: 10px 14px;
  background: #ffb48e12;
  color: #ffbb98;
  border-radius: 8px;
  font-size: 14px;
}
.decision-bar,
.tabs {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.decision h2 {
  margin: 0 0 0 auto;
  font-size: 18px;
}
.tabs {
  margin: 16px 0;
  gap: 5px;
  border-bottom: 1px solid var(--line);
  padding-bottom: 10px;
}
.tabs button[aria-pressed='true'] {
  background: var(--color-accent);
  color: #251b11;
  font-weight: 650;
}
.assumptions {
  padding: 12px 14px;
  background: #1a1715;
  border: 1px solid var(--line);
  border-radius: 10px;
  margin-bottom: 16px;
}
.assumptions .decision-bar {
  margin: 10px 0 7px;
}
.reference {
  display: flex;
  align-items: center;
  min-width: 0;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 13px;
}
.reference select {
  color-scheme: dark;
  max-width: min(100%, 260px);
  min-width: 0;
  color: inherit;
  background: #171513;
  border: 1px solid var(--line);
  border-radius: 8px;
  min-height: 38px;
  padding: 8px 10px;
  font: inherit;
}
.assumptions small,
.site-summary small {
  display: block;
  color: var(--color-muted-light);
  font-size: 13px;
  line-height: 1.55;
}
.assumptions [role='alert'],
.notice {
  color: #ffb193;
}
.shortlist {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 270px), 1fr));
  gap: 12px;
}
.site-summary {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 16px;
  min-width: 0;
}
.site-summary h3 {
  font-size: 18px;
  line-height: 1.3;
  margin: 4px 0 12px;
}
.action {
  padding: 10px 12px;
  font-size: 14px;
  line-height: 1.5;
  border-left: 3px solid currentColor;
  background: #ffffff06;
}
.action b {
  display: block;
}
.check,
.site-summary .premium {
  color: var(--accent);
}
.go {
  color: #94dbb8;
}
.stop {
  color: #ffae91;
}
.site-summary dl {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  margin: 0;
  gap: 8px;
  font-size: 14px;
}
.site-summary dt {
  color: var(--color-muted-light);
}
.site-summary dd {
  margin: 0;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.site-summary details {
  font-size: 14px;
  line-height: 1.5;
}
.site-summary ul {
  padding-inline-start: 18px;
}
.site-summary summary {
  cursor: pointer;
}
.site-summary .edit {
  margin-top: auto;
  align-self: start;
}
</style>
