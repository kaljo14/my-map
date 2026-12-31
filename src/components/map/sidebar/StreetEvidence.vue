<script setup lang="ts">
import { computed } from 'vue'
import { lang } from '@/language'
import MainStreetKey from '../MainStreetKey.vue'
import { say, streetMeasures } from '@/composables/intelligence'
import {
  compareStreets,
  streetSummary,
  type StreetSection,
} from '@/composables/streetFootfall'

const props = defineProps<{ point: StreetSection; first?: StreetSection }>()
const emit = defineEmits<{ compare: [point?: StreetSection] }>()
const t = (en: string, bg: string) => (lang.value === 'bg' ? bg : en)
const ratings = computed(() =>
  (['score', 'local'] as const).map((field) => ({
    field,
    title: say(
      streetMeasures[field === 'score' ? 'city' : 'local'],
      lang.value,
    ),
    ...streetSummary(props.point[field], lang.value, field === 'local'),
  })),
)
const warning = computed(
  () =>
    [
      '',
      t(
        'Near the map edge. Routes and places may be missing.',
        'До края на картата. Може да липсват маршрути и обекти.',
      ),
      t(
        'Check the mall entrances. Shoppers may stay inside.',
        'Проверете входовете на мола. Купувачите може да останат вътре.',
      ),
      t(
        'No modelled routes here. Check the actual walking path.',
        'Няма моделирани маршрути тук. Проверете откъде минават хората.',
      ),
      t(
        'No destinations mapped within 200 m. Check for missing places.',
        'Няма нанесени обекти до 200 м. Проверете за пропуски.',
      ),
      t(
        'Section under 10 m. Check the adjoining sections too.',
        'Участък под 10 м. Сравнете и съседните участъци.',
      ),
      t(
        'The score changes substantially with model settings.',
        'Оценката зависи силно от настройките на модела.',
      ),
    ][props.point.risk],
)

const advice = computed(() => {
  if (!props.first) return ''
  switch (compareStreets(props.first, props.point)) {
    case 'same':
      return t(
        'Same section. Tap a different one.',
        'Същият участък. Изберете друг.',
      )
    case 'missing':
      return t(
        'Too little evidence to compare.',
        'Данните не стигат за сравнение.',
      )
    case 'close':
      return t(
        'Too close to rank. Count people at both doors at matching times.',
        'Близки оценки. Пребройте минувачите пред двата входа в едни и същи часове.',
      )
    case 'diverge':
      return t(
        'Nearby place counts don’t support the ranking. Check both sites.',
        'Броят на обектите не подкрепя класирането. Проверете и двете места.',
      )
    case 'verify':
      return t(
        'Check both sites. Street access or limited data could change the order.',
        'Проверете и двете места. Достъпът или непълни данни могат да променят класирането.',
      )
    case 'overlap':
      return t(
        'The score ranges overlap. Check both sites.',
        'Диапазоните се припокриват. Проверете и двете места.',
      )
    case 'first':
      return t(
        'A scores higher and has more places within 200 m. Check both doors.',
        'А има по-висока оценка и повече обекти до 200 м. Проверете и двата входа.',
      )
    case 'second':
      return t(
        'B scores higher and has more places within 200 m. Check both doors.',
        'Б има по-висока оценка и повече обекти до 200 м. Проверете и двата входа.',
      )
    default:
      return ''
  }
})
const metrics = computed(
  () =>
    [
      [t('Shops', 'Магазини'), props.point.shops],
      [t('Food & drink', 'Заведения'), props.point.food],
      [t('Services', 'Услуги'), props.point.services],
      [t('Leisure & sights', 'Отдих и туризъм'), props.point.attractions],
      [t('Stops & entries', 'Спирки и входове'), props.point.transit],
      [t('Est. residents', 'Жители (прибл.)'), props.point.people],
    ] as const,
)
const factors = computed(
  () =>
    [
      [t('Walking routes', 'Пешеходни маршрути'), props.point.routes],
      [t('Destinations', 'Обекти'), props.point.places],
      [t('Residents', 'Жители'), props.point.residents],
      [t('Transit', 'Транспорт'), props.point.stops],
      [t('Flow along street', 'Поток по улицата'), props.point.corridor],
      [
        t('Place density · 1 km', 'Гъстота на обектите · 1 км'),
        props.point.density,
      ],
    ] as const,
)
const distance = (metres: number) =>
  t('Within ' + metres + ' m', 'До ' + metres + ' м')
const localLabel = (rank: number) =>
  rank ? streetSummary(rank, lang.value, true).label : '—'
</script>

<template>
  <div class="evidence">
    <MainStreetKey v-if="point.main && !first" />
    <table v-if="first" class="comparison">
      <thead>
        <tr>
          <th>{{ t('Street section', 'Участък') }}</th>
          <th>A · {{ first.name || t('Unnamed', 'Без име') }}</th>
          <th>
            {{ t('B', 'Б') }} · {{ point.name || t('Unnamed', 'Без име') }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="{ field, title } in ratings" :key="field">
          <th>{{ title }}</th>
          <td>
            {{
              field === 'local' ? localLabel(first.local) : first.score || '—'
            }}
          </td>
          <td>
            {{
              field === 'local' ? localLabel(point.local) : point.score || '—'
            }}
          </td>
        </tr>
        <tr v-for="radius in [50, 200]" :key="radius">
          <th>{{ distance(radius) }}</th>
          <td>{{ radius === 50 ? first.near : first.total }}</td>
          <td>{{ radius === 50 ? point.near : point.total }}</td>
        </tr>
      </tbody>
    </table>
    <div v-else-if="point.score" class="ratings">
      <div
        v-for="{ field, title, color, label } in ratings"
        :key="field"
        class="street-score"
        :style="{ borderColor: color }"
      >
        {{ title }}
        <strong>{{ label }}</strong>
      </div>
    </div>
    <strong v-else>{{ streetSummary(0, lang).label }}</strong>
    <div v-if="point.score" class="hint">
      <span v-if="point.road === 1">
        {{ t('Pedestrian street', 'Пешеходна улица') }} ·
      </span>
      {{
        t(
          'Estimated activity. The busiest section in Sofia sets the scale at 100.',
          'Прогноза за пешеходния поток. Най-оживеният участък в София получава 100.',
        )
      }}
    </div>
    <div v-if="!first" class="totals">
      <div>
        {{ distance(50) }} <span>{{ point.near }}</span>
      </div>
      <div>
        {{ distance(200) }} <span>{{ point.total }}</span>
      </div>
    </div>
    <div class="hint">
      {{
        t(
          'Mapped places by distance from the section midpoint.',
          'Обекти по права линия от средата на участъка.',
        )
      }}
    </div>
    <div v-if="point.indoor" class="indoor">
      {{
        t('Inside malls, excluded within 200 m', 'В молове, изключени до 200 м')
      }}
      · {{ point.indoor }}
    </div>
    <div v-if="first" class="advice">{{ advice }}</div>
    <div v-if="point.road === 2 || (point.score && warning)" class="warning">
      <span v-if="point.road === 2"
        >{{
          t(
            'Major road. Check crossings and your side of the street.',
            'Главен път. Проверете пресичанията и тротоара пред имота.',
          )
        }}
      </span>
      <span v-if="point.score">{{ warning }}</span>
    </div>
    <details :open="!first && !point.indoor && point.road !== 2 && !warning">
      <summary>{{ t('What’s within 200 m', 'Какво има до 200 м') }}</summary>
      <div class="street-nearby">
        <span v-for="[label, value] in metrics" :key="label"
          >{{ label }} <span>{{ value }}</span></span
        >
      </div>
    </details>
    <details v-if="point.score">
      <summary>
        {{ t('Sofia rating by scenario', 'Оценка за София по сценарии') }} ·
        {{
          point.low === point.high ? point.score : point.low + '–' + point.high
        }}
      </summary>
      <div class="hint">
        {{
          t(
            'Five scenarios vary local weights or distance. Sustained walking routes along the street and places within 1 km also influence the rating. Inputs are scaled to 100.',
            'Пет варианта с различни местни тежести или радиус. Влияят също потокът по съседни участъци на същата улица и обектите до 1 км. Показателите са по скала до 100.',
          )
        }}
      </div>
      <div class="street-factors">
        <template v-for="[label, value] in factors" :key="label">
          <span>{{ label }}</span>
          <meter :aria-label="label" :value="value" min="0" max="100"></meter>
          <span>{{ value }}</span>
        </template>
      </div>
    </details>
    <button v-if="first" type="button" @click="emit('compare')">
      {{ t('Clear comparison', 'Изчистете сравнението') }}
    </button>
    <button
      v-else-if="point.score"
      type="button"
      @click="emit('compare', point)"
    >
      {{ t('Compare this section', 'Сравнете този участък') }}
    </button>
  </div>
</template>
<style scoped>
.evidence {
  display: grid;
  gap: 5px;
  font-variant-numeric: tabular-nums;
}
.hint {
  color: #525f72;
  font-size: 12px;
}
.ratings {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
}
.street-score {
  font-size: 12px;
  border-left: 4px solid;
  padding-left: 7px;
}
.street-score strong {
  display: block;
  font-size: 13px;
}
.totals,
.street-nearby {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  padding: 6px 8px;
  border-radius: 6px;
  background: #f0f3f7;
  gap: 3px 12px;
  font-size: 12px;
}
.totals {
  background: #e4f4f2;
  color: #104f50;
}
.totals > div,
.street-nearby > span {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 3px;
}
.totals span {
  font-size: 17px;
  font-weight: 700;
}
.street-nearby span span {
  font-weight: 700;
}
.street-factors {
  display: grid;
  grid-template-columns: auto 1fr 26px;
  font-size: 12px;
  align-items: center;
  gap: 2px 6px;
}
meter {
  width: 100%;
  height: 12px;
}
meter::-webkit-meter-optimum-value {
  background: #116e85;
}
meter + span {
  text-align: right;
}
table {
  width: 100%;
  table-layout: fixed;
  font-size: 12px;
  border-collapse: collapse;
}
th,
td {
  text-align: right;
  padding: 3px 4px;
}
th:first-child {
  text-align: left;
}
tbody tr:nth-child(odd) {
  background: #e4f4f2;
}
td {
  font-weight: 700;
  font-size: 14px;
}
.warning,
.advice {
  font-size: 12px;
  border-radius: 6px;
  padding: 6px 8px;
}
.warning {
  display: grid;
  gap: 2px;
  background: #fff0d6;
  color: #7f3b07;
}
.indoor {
  color: #7f3b07;
  font-weight: 600;
}
.advice {
  background: #eaf1ff;
  color: #174584;
  font-weight: 600;
}
summary {
  color: #254973;
  cursor: pointer;
  padding: 4px 0;
  font-weight: 600;
}
button {
  background: white;
  color: #15558b;
  font-weight: 600;
  min-height: 36px;
  border: 1px solid #aac5df;
  border-radius: 8px;
  cursor: pointer;
}
button:hover {
  background: #e7f2ff;
}
@media (pointer: coarse) {
  button {
    min-height: 44px;
  }
  summary {
    padding: 8px 0;
  }
}
</style>
