<script setup lang="ts">
import { computed, ref } from 'vue'
import { regionalLocale } from '@/language'
import { wording as w, webLink } from '@/composables/businessEvidence'
import type { SiteRow } from './site'
import {
  comparable,
  confirmed,
  conflicts,
  currentCounts,
  currentApproaches,
  emptyField,
  matchedWindows,
  modeLabels,
  observationDays,
  overlaps,
  publicNotices,
  queueLabels,
  visibilityLabels,
  weatherLabels,
  type Notice,
  type Count,
} from './field'
import type { TradingSelection } from './tradingHours'
import FieldRoute from './FieldRoute.vue'

const props = defineProps<{ rows: SiteRow[]; trading?: TradingSelection }>()
const check = ref('')
const mode = ref<Notice['mode'] | ''>('')
const windows = computed(() => matchedWindows(props.rows.map((r) => r.data)))
function label(x: readonly [string, string]) {
  return w(x[0], x[1])
}
function when(c: Count) {
  const day = new Intl.DateTimeFormat(regionalLocale.value, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(c.date + 'T00:00:00Z'),
  )
  return [day, c.time, c.minutes + w(' min', ' мин'), label(weatherLabels[c.weather])].join(' · ')
}
const summaries = computed(() =>
  windows.value.map((group) => ({
    when: when(group.flat()[0]!),
    counts: group.map((xs, i) => ({ name: props.rows[i]!.data.name, xs })),
    repeat: group.some((xs) => xs.length < 2),
  })),
)
const sites = computed(() =>
  props.rows.map(({ id, data }, i) => {
    const f = data.field ?? emptyField()
    const dates = observationDays(data)
    const notices = f.notices
      .filter((n) => !mode.value || mode.value === n.mode)
      .map((n) => {
        const d = conflicts(n, f, dates)
        const match = !!check.value && overlaps(n, check.value)
        const flags = [
          d.opening && w('Opening week', 'Седмица на откриване'),
          d.fitout && w('Fit-out', 'Ремонт'),
          ...d.visits,
          match && !d.visits.includes(check.value) && check.value,
        ]
          .filter(Boolean)
          .join(' · ')
        return { n, flags, link: webLink(n.source), match }
      })
      .sort((a, b) => Number(!!b.flags) - Number(!!a.flags))
    return {
      id,
      i,
      data,
      f,
      door: confirmed(data.location),
      counts: currentCounts(data),
      routes: currentApproaches(data),
      notices,
    }
  }),
)
</script>
<template>
  <section class="field-comparison">
    <h3>{{ w('Same-side passerby counts', 'Минувачи от страната на витрината') }}</h3>
    <p>
      {{
        w(
          'Compare the same weekday, start, duration and weather. Use both directions and avoid events or access changes. Add observations in Review site.',
          'Сравнявайте в същия ден от седмицата, час, продължителност и време. Бройте и двете посоки извън събития и ограничения. Добавете наблюдения в прегледа на обекта.',
        )
      }}
    </p>
    <p v-if="!summaries.length" class="prompt">
      {{
        w(
          'No matched visits yet. Repeat the same window at two confirmed entrances.',
          'Няма съпоставими огледи. Повторете броенето за същия период при два потвърдени входа.',
        )
      }}
    </p>
    <article v-for="group in summaries" :key="group.when" class="window">
      <b>{{ group.when }}</b>
      <div v-for="({ name, xs }, i) in group.counts" :key="i" class="row">
        <span>{{ i + 1 }} · {{ name }}</span>
        <span v-if="!xs.length">{{ w('Repeat this window', 'Повторете за този период') }}</span>
        <span v-else class="samples"
          ><span v-for="c in xs" :key="c.date"
            ><b>{{ c.passers }}</b> · {{ c.date }}</span
          ></span
        >
      </div>
      <small v-if="group.repeat">{{
        w('Repeat on another matching day before drawing conclusions.', 'Повторете в друг сравним ден преди изводи.')
      }}</small>
      <small>{{
        w(
          'Raw counts for each visit. Purchases and daily volume remain unknown.',
          'Брой за всеки оглед. Покупките и дневният поток остават неизвестни.',
        )
      }}</small>
    </article>
    <h3>{{ w('Access checks', 'Проверки на достъпа') }}</h3>
    <div class="controls">
      <label>{{ w('Also check this date', 'Проверете и тази дата') }}<input type="date" v-model="check" /></label>
      <label
        >{{ w('Show notices for', 'Покажи ограничения за')
        }}<select v-model="mode">
          <option value="">{{ w('All modes', 'Всички') }}</option>
          <option v-for="(text, key) in modeLabels" :key="key" :value="key">{{ label(text) }}</option>
        </select></label
      >
    </div>
    <p>
      {{
        w(
          'Alerts use notices you saved. Verify each affected approach. A road closure can leave pedestrian access unchanged.',
          'Сигналите използват въведените ограничения. Проверявайте конкретния подход. Затворена улица може да остане достъпна за пешеходци.',
        )
      }}
    </p>
    <div class="links">
      <a v-for="link in publicNotices" :key="link.url" :href="link.url" target="_blank" rel="noopener noreferrer"
        >{{ label(link.label) }} ↗</a
      >
    </div>
    <div class="cards">
      <article v-for="site in sites" :key="site.id">
        <h4>{{ site.i + 1 }} · {{ site.data.name }}</h4>
        <small
          >{{ w('Fit-out', 'Ремонт') }} · {{ site.f.fitout || '—' }}<br />{{ w('Opening', 'Откриване') }} ·
          {{ site.f.opening || '—' }}</small
        >
        <small v-if="!site.notices.length">{{
          w(
            'No saved notice for this selection. Check official updates.',
            'Няма запазено ограничение за избора. Проверете официалните съобщения.',
          )
        }}</small>
        <small v-else-if="check && !site.notices.some((n) => n.match)"
          >{{ w('No saved notice on', 'Няма запазено ограничение за') }} {{ check }}</small
        >
        <div v-for="({ n, flags, link }, i) in site.notices" :key="i" :class="['notice', { alert: flags }]">
          <b v-if="flags">{{ w('Check access', 'Проверете достъпа') }} · {{ flags }}</b>
          <div>{{ label(modeLabels[n.mode]) }} · {{ n.name }}</div>
          <small
            >{{ n.from }} – {{ n.to }} ·
            {{ n.checked ? w('Confirmed', 'Потвърдено') + ' ' + n.checked : w('Unconfirmed', 'Непотвърдено') }}</small
          >
          <a v-if="link" :href="link" target="_blank" rel="noopener noreferrer">{{ w('Source', 'Източник') }} ↗</a>
          <small v-else-if="n.source">{{ n.source }}</small>
        </div>
        <p v-if="!site.door" class="prompt">
          {{
            w(
              'Confirm the exact entrance to compare routes and counts.',
              'Потвърдете точния вход, за да сравните подходи и броения.',
            )
          }}
        </p>
        <template v-else>
          <h5>{{ w('Storefront counts', 'Броене пред обекта') }} · {{ site.counts.length }}</h5>
          <small v-if="!site.counts.length">{{
            w('Record a timed count at this door.', 'Запишете броене за определен период при този вход.')
          }}</small>
          <div v-for="(c, i) in site.counts" :key="i" class="observation">
            <b>{{ c.passers }}</b> · {{ c.date }} · {{ when(c) }}
            <small>{{ label(visibilityLabels[c.visibility]) }} · {{ label(queueLabels[c.queue]) }}</small>
            <small v-if="!comparable(c, site.f.notices)" class="prompt"
              >{{ w('Excluded from matches. Repeat this visit.', 'Извън сравнението. Повторете огледа.') }}
              {{ c.event }} {{ c.direction === 'one' ? w('One direction', 'Една посока') : '' }}</small
            >
            <small v-if="c.note">{{ c.note }}</small>
          </div>
          <h5>{{ w('Approaches', 'Подходи') }} · {{ site.routes.length }}</h5>
          <small v-if="!site.routes.length">{{
            w(
              'Add a nearby metro exit or a named starting point in Review site.',
              'Добавете близък изход на метрото или друга начална точка в прегледа на обекта.',
            )
          }}</small>
          <div v-for="(a, i) in site.routes" :key="i" class="approach">
            <b>{{ a.name }}</b>
            <small>{{
              a.walked
                ? w('Walked', 'Проверено пеша') + ' ' + a.walked
                : w('Walk this route to check access.', 'Проверете маршрута пеша.')
            }}</small>
            <small v-if="a.note">{{ a.note }}</small>
            <FieldRoute
              :approach="a"
              :trading="trading"
              :profile="rows[0]?.data.plan?.profile ?? 'retail'"
              :time="rows[0]?.data.plan?.time"
            />
          </div>
        </template>
        <small v-if="site.counts.length < site.f.counts.length || site.routes.length < site.f.approaches.length">{{
          w(
            'Evidence for other or unconfirmed pins remains in the editor.',
            'Данните за други или непотвърдени точки са запазени в редактора.',
          )
        }}</small>
      </article>
    </div>
  </section>
</template>
<style scoped>
.field-comparison {
  line-height: 1.55;
  font-size: 14px;
  min-width: 0;
  overflow-wrap: anywhere;
}
h3 {
  font-size: 17px;
  margin: 18px 0 7px;
}
h4 {
  margin: 0 0 7px;
  font-size: 16px;
}
h5 {
  font-size: 14px;
  margin: 16px 0 4px;
  padding-top: 12px;
  border-top: 1px solid var(--line, #8885);
}
p,
small {
  display: block;
  margin: 5px 0 8px;
  line-height: 1.55;
}
small {
  font-size: 12px;
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr));
  gap: 12px;
  align-items: start;
}
article {
  border-radius: 11px;
  border: 1px solid var(--line, #8885);
  padding: 14px;
  min-width: 0;
}
.window {
  margin-bottom: 10px;
  font-variant-numeric: tabular-nums;
}
.window > b {
  color: var(--accent);
}
.row,
.controls,
.links,
.samples {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
}
.controls {
  margin-bottom: 10px;
}
.controls label {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.controls input,
.controls select {
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  font: inherit;
  min-height: 42px;
  padding: 8px 10px;
  border: 1px solid var(--line, #554b43);
  border-radius: 8px;
  background: #1a1715;
  color: var(--color-text, #f8f2ed);
  color-scheme: dark;
}
@media (max-width: 510px) {
  .controls label,
  .controls select,
  .controls input {
    width: 100%;
  }
}
.links {
  margin-bottom: 14px;
}
.links a,
article a {
  text-decoration: underline;
  text-underline-offset: 2px;
  color: var(--accent);
}
.row,
.approach + .approach,
.observation + .observation {
  justify-content: space-between;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--line, #8885);
}
.notice,
.prompt {
  padding: 8px 10px;
  margin: 8px 0;
  background: #8881;
  border-radius: 6px;
}
.alert,
.prompt {
  background: #d8922218;
  border-left: 3px solid #d89222;
}
</style>
