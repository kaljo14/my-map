<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { lang, regionalLocale } from '@/language'
import { wording as t } from '@/composables/businessEvidence'
import { say, type Label } from '@/composables/intelligence'
import type { SiteRow } from './site'
import type { Profile } from './plan'
import {
  loadTradingPlaces,
  tradingCategories,
  tradingCoverage,
  tradingDate,
  tradingDefaults,
  tradingLabels,
  tradingProximity,
  tradingReport,
  tradingRoles,
  tradingUrl,
  validTradingTime,
  type TradingCategory,
  type TradingPlace,
  type TradingRadius,
  type TradingRole,
  type TradingSelection,
  type TradingState,
} from './tradingHours'

const props = defineProps<{
  rows: SiteRow[]
  profile: Profile
  initialTime?: string
}>()
const model = defineModel<TradingSelection>('trading')
const defaults = () => tradingDefaults(props.profile, props.initialTime)
const selection = computed(() => model.value ?? defaults())
function update(fields: Partial<TradingSelection>) {
  model.value = { ...selection.value, ...fields }
}
watch(
  () => props.profile,
  () => {
    model.value = defaults()
  },
)
const valid = computed(() => validTradingTime(selection.value.date, selection.value.time))
const weekday = computed(() =>
  valid.value
    ? new Intl.DateTimeFormat(regionalLocale.value, {
        weekday: 'long',
        timeZone: 'UTC',
      }).format(new Date(selection.value.date + 'T12:00Z'))
    : '',
)
const date = computed({
  get: () => selection.value.date,
  set: (date: string) => update({ date }),
})
const time = computed({
  get: () => selection.value.time,
  set: (time: string) => update({ time }),
})
const radius = ref<TradingRadius>(500)
const roles: Record<TradingRole, Label> = {
  direct: ['Direct competitor', 'Пряк конкурент'],
  substitute: ['Substitute', 'Алтернатива'],
  anchor: ['Anchor', 'Привлича клиенти'],
  both: ['Competitor + anchor', 'Конкурент и привлича клиенти'],
  ignore: ['Exclude', 'Изключи'],
}
const summaries = {
  direct: ['Competitors', 'Конкуренти'],
  substitute: ['Substitutes', 'Алтернативи'],
  anchor: ['Anchors', 'Привличащи обекти'],
} as const
const states: Record<TradingState, Label> = {
  open: ['Listed open', 'Отворено по график'],
  closed: ['Listed closed', 'Затворено по график'],
  unknown: ['Hours unclear', 'Неясно работно време'],
}
const times = ['07:45', '09:00', '13:00', '18:30', '20:30']
const points = computed(() => props.rows.map((row) => row.data.location.point))
const usable = computed(
  () => points.value.filter((point) => tradingCoverage(point, radius.value) === 'complete').length,
)
const places = shallowRef<TradingPlace[]>()
const failed = ref(false)
async function load() {
  failed.value = false
  try {
    places.value = await loadTradingPlaces()
  } catch {
    failed.value = true
  }
}
watch(
  usable,
  (count) => {
    if (count && !places.value) void load()
  },
  { immediate: true },
)
const near = computed(() => tradingProximity(points.value, places.value ?? [], radius.value))
const report = computed(() => tradingReport(near.value, selection.value))
const columns = computed(() =>
  props.rows.map(({ id, data }, i) => ({
    id,
    name: data.name,
    possible: data.location.evidence === 'candidate',
    coverage: near.value.coverage[i],
    groups: report.value.totals[i],
  })),
)
const totalsByCategory = computed(() => {
  const values = new Map<TradingCategory, number>()
  for (const { place } of near.value.hits) values.set(place.category, (values.get(place.category) ?? 0) + 1)
  return values
})
const activeCategories = computed(() =>
  tradingCategories.filter((c) => (selection.value.roles[c] ?? 'ignore') !== 'ignore'),
)
const hasOverrides = computed(() => Object.keys(selection.value.overrides).length > 0)
function changeCategory(category: TradingCategory, event: Event) {
  const role = (event.target as HTMLSelectElement).value as TradingRole
  update({ roles: { ...selection.value.roles, [category]: role } })
}
function changePlace(id: number, event: Event) {
  const choice = (event.target as HTMLSelectElement).value as TradingRole | ''
  const overrides = { ...selection.value.overrides }
  if (choice) overrides[id] = choice
  else delete overrides[id]
  update({ overrides })
}
function label(place: TradingPlace) {
  return place.name || t('Unnamed point', 'Точка без име') + ' #' + place.id
}
const filter = ref<'all' | TradingState>('all')
const category = ref<TradingCategory | 'all'>('all')
const reach = ref<'all' | 'shared' | 'unique'>('all')
const role = ref<'included' | 'ignore' | keyof typeof summaries>('included')
const siteId = ref('')
const eligible = computed(() =>
  columns.value.map((site, i) => ({ ...site, i })).filter((site) => site.coverage === 'complete'),
)
watch(eligible, (choices) => {
  if (choices.length < 2 || !choices.some((site) => site.id === siteId.value)) siteId.value = ''
})
const siteIndex = computed(() => props.rows.findIndex((row) => row.id === siteId.value))
const limit = ref(12)
watch([radius, filter, category, reach, role, siteId], () => {
  limit.value = 12
})
watch(usable, (count) => {
  if (count < 2) reach.value = 'all'
})
function clearFilters() {
  siteId.value = ''
  filter.value = 'all'
  category.value = 'all'
  role.value = 'included'
  reach.value = 'all'
}
const results = computed(() =>
  report.value.items.filter((item) => {
    if (siteIndex.value >= 0 && item.distances[siteIndex.value] === null) return false
    if (category.value !== 'all' && item.place.category !== category.value) return false
    if (filter.value !== 'all' && item.state !== filter.value) return false
    if ((reach.value === 'shared' && item.count < 2) || (reach.value === 'unique' && item.count !== 1)) return false
    if (role.value === 'included') return item.role !== 'ignore'
    return item.role === role.value || (item.role === 'both' && ['direct', 'anchor'].includes(role.value))
  }),
)
const hasBoth = computed(() => report.value.items.some((item) => item.role === 'both'))
const unit = computed(() => t('m', 'м'))
</script>

<template>
  <section class="hours" :aria-label="t('Competition during my hours', 'Конкуренция в работното ми време')">
    <div class="schedule">
      <label>
        {{ t('Date', 'Дата') }} · {{ weekday }}
        <input v-model="date" type="date" />
      </label>
      <label>
        {{ t('Sofia time', 'Час в София') }}
        <input v-model="time" type="time" />
      </label>
      <div>
        <span>{{ t('Straight-line radius', 'Радиус по права линия') }}</span>
        <div class="switch">
          <button
            v-for="r in [150, 500] as const"
            :key="r"
            type="button"
            :aria-pressed="radius === r"
            @click="radius = r"
          >
            {{ r }} {{ unit }}
          </button>
        </div>
      </div>
      <div class="times">
        <button v-for="at in times" :key="at" type="button" :aria-pressed="time === at" @click="time = at">
          {{ at }}
        </button>
      </div>
    </div>
    <p v-if="!valid" class="warn" role="alert">
      {{ t('Choose a valid date and time in Sofia.', 'Изберете валидна дата и час в София.') }}
    </p>
    <p v-else-if="usable && failed" role="alert">
      {{ t('Could not load the opening hours.', 'Работното време не се зареди.') }}
      <button type="button" @click="load">
        {{ t('Retry', 'Опитай отново') }}
      </button>
    </p>
    <p v-else-if="usable && !places" role="status">
      {{ t('Loading listed hours…', 'Зареждане на работното време…') }}
    </p>
    <template v-else>
      <details v-if="usable" class="config">
        <summary>
          {{ t('Edit categories and roles', 'Категории и роли') }} ·
          {{ activeCategories.length }}
          <span>{{ activeCategories.map((c) => say(tradingLabels[c], lang)).join(' · ') }}</span>
        </summary>
        <p>
          {{
            t(
              'Substitutes meet a similar need. Anchors may draw visitors. A point can be both an anchor and a competitor. Numbers count distinct mapped points across eligible sites.',
              'Алтернативите покриват сходна нужда. Един обект може да привлича посетители и да е конкурент. Броят е за различни точки общо около всички обхванати локации.',
            )
          }}
        </p>
        <div class="categories">
          <label v-for="c in tradingCategories" :key="c">
            {{ say(tradingLabels[c], lang) }} ·
            {{ totalsByCategory.get(c) ?? 0 }}
            <select :value="selection.roles[c] ?? 'ignore'" @change="changeCategory(c, $event)">
              <option v-for="r in tradingRoles" :key="r" :value="r">
                {{ say(roles[r], lang) }}
              </option>
            </select>
          </label>
        </div>
        <button type="button" @click="update({ roles: defaults().roles })">
          {{ t('Reset categories', 'Начални категории') }}
        </button>
      </details>
      <div v-if="hasOverrides && usable" class="actions">
        <small>{{
          t(
            'Individual roles override categories at all sites.',
            'Индивидуалните роли имат предимство пред категориите за всички локации.',
          )
        }}</small>
        <button type="button" @click="update({ overrides: {} })">
          {{ t('Clear individual roles', 'Изчисти индивидуалните роли') }}
        </button>
      </div>
      <p v-if="usable && !report.items.some((item) => item.role === 'direct' || item.role === 'both')">
        {{
          t(
            'No direct competitors selected nearby. Check the categories and confirm nearby businesses in person.',
            'Няма избрани преки конкуренти наблизо. Проверете категориите и потвърдете обектите на място.',
          )
        }}
      </p>
      <div v-if="usable" class="legend">
        <span class="open">{{ t('Listed open', 'Отворени по график') }}</span>
        <span class="closed">{{ t('Listed closed', 'Затворени по график') }}</span>
        <span class="unknown">{{ t('Hours unclear', 'Неясни часове') }}</span>
      </div>
      <div class="sites" aria-live="polite">
        <article v-for="(site, i) in columns" :key="site.id">
          <h4>
            <b>{{ i + 1 }}</b
            >{{ site.name }}
          </h4>
          <p v-if="site.coverage === 'unplaced'">
            {{
              t('Mark the entrance to compare nearby places.', 'Посочете входа за сравнение на близките обекти.')
            }}
          </p>
          <p v-else-if="site.coverage === 'partial'" class="warn">
            {{
              t(
                'Radius crosses the data boundary. Counts unavailable.',
                'Радиусът излиза извън обхвата на данните. Липсват надеждни стойности.',
              )
            }}
          </p>
          <template v-else-if="site.groups">
            <small v-if="site.possible" class="warn">{{ t('Possible location', 'Възможна локация') }}</small>
            <template v-if="site.groups.all.total">
              <div class="stack" aria-hidden="true">
                <i
                  v-for="(_, state) in states"
                  :key="state"
                  :class="state"
                  :style="{ flexGrow: site.groups.all[state] }"
                ></i>
              </div>
              <div class="counts" v-for="(text, key) in summaries" :key="key">
                <span>{{ say(text, lang) }}</span>
                <span
                  v-if="site.groups[key].total && site.groups[key].unknown === site.groups[key].total"
                  class="uncertain"
                >
                  {{ t('Check hours', 'За проверка') }} ·
                  {{ site.groups[key].total }}
                </span>
                <template v-else-if="site.groups[key].total">
                  <strong
                    v-for="(stateLabel, state) in states"
                    :key="state"
                    :class="state"
                    :title="say(stateLabel, lang)"
                    :aria-label="say(stateLabel, lang) + ' ' + site.groups[key][state]"
                  >
                    {{ site.groups[key][state] }}
                  </strong>
                </template>
                <span v-else class="absent" :title="t('No matching points', 'Няма съвпадащи точки')">—</span>
              </div>
              <small class="point-totals">
                <span>{{ t('Points', 'Точки') }} · {{ site.groups.all.total }}</span>
                <span v-if="usable > 1">
                  {{ t('Shared', 'Общи') }} {{ site.groups.shared }} ·
                  {{ t('Only here', 'Само тук') }} {{ site.groups.all.total - site.groups.shared }}
                </span>
              </small>
              <p
                v-if="site.groups.direct.total && site.groups.direct.unknown === site.groups.direct.total"
                class="warn"
              >
                {{
                  t(
                    'Verify hours for all mapped competitors.',
                    'Проверете работното време на всички нанесени конкуренти.',
                  )
                }}
              </p>
            </template>
            <p v-else>
              {{
                t(
                  'No mapped points in the chosen categories. Check on site.',
                  'Няма точки в избраните категории. Проверете на място.',
                )
              }}
            </p>
          </template>
        </article>
      </div>
      <p v-if="hasBoth">
        {{
          t(
            'Competitor + anchor appears in both rows and counts once toward total points.',
            'Обект с две роли участва в двата реда, но се брои веднъж в общия брой.',
          )
        }}
      </p>
      <template v-if="usable">
        <div class="actions">
          <h3>
            {{ t('Places to check', 'Обекти за проверка') }} ·
            {{ results.length }}
          </h3>
          <button type="button" @click="clearFilters">
            {{ t('Reset list filters', 'Изчисти филтрите на списъка') }}
          </button>
        </div>
        <div class="filters">
          <label v-if="usable > 1"
            >{{ t('Near site', 'До локация') }}
            <select v-model="siteId">
              <option value="">
                {{ t('All mapped sites', 'Всички с точка') }}
              </option>
              <option v-for="site in eligible" :key="site.id" :value="site.id">
                {{ site.i + 1 }} · {{ site.name }}
              </option>
            </select>
          </label>
          <label
            >{{ t('Role', 'Роля') }}
            <select v-model="role">
              <option value="included">
                {{ t('All included', 'Всички включени') }}
              </option>
              <option v-for="(text, key) in summaries" :key="key" :value="key">
                {{ say(text, lang) }}
              </option>
              <option value="ignore">{{ t('Excluded', 'Изключени') }}</option>
            </select>
          </label>
          <label
            >{{ t('Category', 'Категория') }}
            <select v-model="category">
              <option value="all">
                {{ t('All categories', 'Всички категории') }}
              </option>
              <option v-for="c in tradingCategories" :key="c" :value="c">
                {{ say(tradingLabels[c], lang) }}
              </option>
            </select>
          </label>
          <label
            >{{ t('Hours', 'Работно време') }}
            <select v-model="filter">
              <option value="all">{{ t('Any status', 'Всеки статус') }}</option>
              <option v-for="(text, state) in states" :key="state" :value="state">
                {{ say(text, lang) }}
              </option>
            </select>
          </label>
          <label v-if="usable > 1"
            >{{ t('Proximity', 'Близост') }}
            <select v-model="reach">
              <option value="all">
                {{ t('Any overlap', 'Всяко припокриване') }}
              </option>
              <option value="shared">
                {{ t('Shared by 2+ sites', 'Общи за поне две') }}
              </option>
              <option value="unique">
                {{ t('Near one site only', 'Само до една') }}
              </option>
            </select>
          </label>
        </div>
        <small>{{
          t(
            'List filters leave the totals above unchanged. Edit a role to update all sites in this comparison.',
            'Филтрите важат само за списъка. Промените по ролите важат за всички локации в това сравнение.',
          )
        }}</small>
        <p v-if="!results.length" role="status">
          {{ t('No points match these filters.', 'Няма точки по тези филтри.') }}
        </p>
        <ul v-else>
          <li v-for="item in results.slice(0, limit)" :key="item.place.id">
            <div>
              <a
                :href="'https://www.openstreetmap.org/node/' + item.place.id"
                target="_blank"
                rel="noopener noreferrer"
                >{{ label(item.place) }} ↗</a
              >
              <small>{{ say(tradingLabels[item.place.category], lang) }}</small>
              <div class="distances">
                <template v-for="(d, i) in item.distances" :key="i">
                  <span v-if="d !== null" :title="columns[i]?.name"
                    ><b>{{ i + 1 }}</b
                    >{{ Math.round(d) }} {{ unit }}</span
                  >
                </template>
              </div>
            </div>
            <div>
              <span :class="item.state">{{ say(states[item.state], lang) }}</span>
              <small>{{ item.place.hours || t('No schedule listed', 'Няма посочен график') }}</small>
            </div>
            <select
              :aria-label="t('Role', 'Роля') + ' · ' + label(item.place)"
              :value="selection.overrides[item.place.id] ?? ''"
              @change="changePlace(item.place.id, $event)"
            >
              <option value="">
                {{ t('Category', 'Категория') }} ·
                {{ say(roles[selection.roles[item.place.category] ?? 'ignore'], lang) }}
              </option>
              <option v-for="r in tradingRoles" :key="r" :value="r">
                {{ say(roles[r], lang) }}
              </option>
            </select>
          </li>
        </ul>
        <button v-if="results.length > limit" type="button" @click="limit += 24">
          {{ t('Show more', 'Покажи още') }} · {{ results.length - limit }}
        </button>
      </template>
    </template>
    <div class="evidence">
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer"
        >© OpenStreetMap contributors</a
      >
      ·
      <a :href="tradingUrl" download>ODbL 1.0 · {{ tradingDate }} ↓</a>
      <p>
        {{
          t(
            'Schedules at the selected minute can be outdated or differ on holidays. Only mapped points are included. A business may be missing or duplicated. Verify hours and the actual walk at the door.',
            'Графикът за избраната минута може да е остарял или различен по празници. Включени са само нанесени точки. Възможни са пропуски или повторения. Проверете часовете и маршрута на място.',
          )
        }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.hours {
  --open: #8fd7bd;
  --unclear: #edc684;
  --shut: #c3b9b2;
  --edge: var(--line, #49433f);
  --highlight: var(--accent, #ffad8b);
  container-type: inline-size;
  min-width: 0;
  color-scheme: dark;
  font: 14px/1.5 system-ui;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.hours :is(h4, ul, p) {
  margin: 0;
}
.hours label,
.hours .schedule > div {
  display: grid;
  align-content: end;
  gap: 4px;
  min-width: 0;
  font-size: 13px;
}
.hours :is(input, button, select) {
  font: inherit;
  border: 1px solid #5b514a;
  color: inherit;
  padding: 7px 10px;
  min-width: 0;
  max-width: 100%;
  min-height: 40px;
  background: #221f1c;
  border-radius: 8px;
}
.hours :is(select, input) {
  width: 100%;
  box-sizing: border-box;
  background: #171514;
  text-overflow: ellipsis;
}
.hours :is(select, button, summary) {
  cursor: pointer;
}
.hours :is(select, button, summary, a, input):focus-visible {
  outline: 2px solid var(--highlight);
  outline-offset: 3px;
}
.hours button:hover {
  border-color: var(--highlight);
}
.hours button[aria-pressed='true'] {
  color: #241b15;
  background: var(--highlight);
  border-color: var(--highlight);
  font-weight: 680;
}
.hours .schedule {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: end;
}
.hours .schedule .times,
.hours .switch {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
}
.hours .schedule .times {
  margin-left: auto;
}
.hours .switch button {
  flex: 1 0 auto;
  min-width: 72px;
  white-space: nowrap;
}
.hours .config {
  margin: 14px 0;
  border-block: 1px solid var(--edge);
  padding-bottom: 0;
}
.hours .config[open] {
  padding-bottom: 14px;
}
.hours summary {
  padding: 10px 0;
  color: var(--highlight);
  font-size: 13px;
  font-weight: 600;
}
.hours summary span {
  color: var(--shut);
  font-weight: 400;
  margin-left: 10px;
}
.hours .categories,
.hours .filters,
.hours .sites {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
  gap: 10px;
  margin: 10px 0;
}
.hours .sites {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 222px), 1fr));
  align-items: stretch;
}
.hours .legend,
.hours .actions,
.hours .distances {
  display: flex;
  gap: 8px 16px;
  flex-wrap: wrap;
  align-items: center;
  font-size: 13px;
}
.hours .legend {
  margin-top: 14px;
}
.hours .legend span::before {
  content: '';
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
  margin-right: 6px;
}
.hours .actions {
  justify-content: space-between;
  margin-top: 16px;
}
.hours article {
  border: 1px solid var(--edge);
  border-radius: 11px;
  padding: 13px;
  background: #ffffff03;
  min-width: 0;
}
.hours h4 {
  font-size: 15px;
  display: flex;
  align-items: baseline;
  font-weight: 650;
  gap: 7px;
}
.hours b {
  display: inline-grid;
  place-items: center;
  min-width: 21px;
  height: 21px;
  border-radius: 50%;
  color: #251b16;
  background: var(--highlight);
  font-size: 12px;
}
.hours .open {
  color: var(--open);
}
.hours .closed {
  color: var(--shut);
}
.hours .warn,
.hours .unknown {
  color: var(--unclear);
}
.hours .stack {
  margin: 13px 0 8px;
  display: flex;
  border-radius: 3px;
  overflow: hidden;
}
.hours .stack i {
  height: 5px;
  background: currentColor;
}
.hours .counts {
  display: grid;
  grid-template-columns: minmax(0, 1fr) repeat(3, 2em);
  gap: 4px;
  padding-block: 4px;
  align-items: center;
  font-size: 13px;
}
.hours .counts strong {
  text-align: right;
  letter-spacing: normal;
  font-size: 15px;
}
.hours .counts:has(.uncertain) {
  grid-template-columns: minmax(0, 1fr) max-content;
}
.hours .point-totals span {
  display: block;
}
.hours .uncertain {
  grid-column: 2/-1;
  text-align: right;
  color: var(--unclear);
  font-size: 12px;
}
.hours .absent {
  grid-column: 2/-1;
  color: var(--shut);
  text-align: right;
}
.hours article p,
.hours article small {
  display: block;
  margin-top: 7px;
}
.hours ul {
  padding: 0;
  list-style: none;
}
.hours li {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr) minmax(140px, 0.8fr);
  align-items: center;
  border-top: 1px solid var(--edge);
  padding: 11px 0;
  gap: 12px;
  font-size: 13px;
}
.hours li:first-child {
  margin-top: 10px;
}
.hours li small {
  display: block;
  margin-top: 3px;
}
.hours li a,
.hours .evidence a {
  color: var(--highlight);
  text-decoration: underline;
  text-underline-offset: 3px;
  text-decoration-color: #ffad8b55;
}
.hours .distances {
  font-size: 12px;
  margin-top: 6px;
  gap: 4px 12px;
}
.hours .distances b {
  background: #3a312d;
  color: var(--highlight);
  margin-right: 5px;
}
.hours .evidence {
  margin-top: 14px;
  padding-top: 10px;
  border-top: 1px solid var(--edge);
  font-size: 12px;
}
.hours .evidence p {
  margin-top: 5px;
}
@container (max-width:850px) {
  .hours .schedule .times {
    margin-left: 0;
  }
  .hours .schedule label,
  .hours .schedule > div {
    flex: auto;
  }
}
@container (max-width:580px) {
  .hours li {
    grid-template-columns: 1fr;
    gap: 8px;
  }
  .hours .schedule {
    gap: 8px;
  }
  .hours .schedule .times {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(48px, 1fr));
    gap: 4px;
  }
  .hours .schedule .times button {
    padding-inline: 3px;
    font-size: 12px;
  }
  .hours .config summary span {
    display: block;
    margin: 4px 0 0;
  }
  .hours .filters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .hours :is(input, button, select) {
    min-height: 44px;
  }
}
</style>
