<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { areaLabel, portalName, rentLabel } from '@/api/adresLocations'
import { key } from '@/api/monitor'
import { regionalLocale } from '@/language'
import { observationDate, wording as t } from '@/composables/businessEvidence'
import { commercialKind, commercialLabel, commercialTypesParam } from '@/composables/commercialListings'
import type { Location } from '@/composables/buildingPicker'
import type { SiteRow, Seed } from './site'
import {
  expansionData,
  expansionMap,
  nearestSection,
  network,
  scoutSections,
  scoutSeed,
  type Section,
  type Radius,
} from './expansion'
import { fetchGroup, inventoryUrl } from './expansionOffers'

const props = defineProps<{ rows: SiteRow[]; portfolio: SiteRow[]; example?: boolean }>()
defineEmits<{ scout: [seed: Seed] }>()
const number = (n: number) => n.toLocaleString(regionalLocale.value, { maximumFractionDigits: 0 })
const metres = (n: number) => number(n) + t(' m', ' м')
const percent = (n: number | null) => (n === null ? '—' : number(n) + '%')
const possible = () => t('Possible pin', 'Непотвърдена точка')
const radius = ref<Radius>(500)
const override = ref(new Map<string, boolean>())
const pinned = (r: SiteRow) => !!r.data.location.point
const all = computed(() => [...new Map([...props.rows, ...props.portfolio].map((r) => [r.id, r])).values()])
const mapped = computed(() => all.value.filter(pinned))
const marked = (r: SiteRow) => override.value.get(r.id) ?? !!r.data.branch
const branches = computed(() => mapped.value.filter(marked))
const excluded = computed(() =>
  all.value.filter((r) => !pinned(r) && (marked(r) || props.rows.some((s) => s.id === r.id))),
)
const candidates = computed(() => props.rows.filter((r) => pinned(r) && !marked(r)))
const points = (rows: SiteRow[]): Location[] => rows.map((r) => r.data.location.point!)
const streets = shallowRef<Section[]>()
const population = shallowRef<Uint16Array>()
const missing = ref<string[]>([])
const refresh = ref(0)
watch(
  [() => mapped.value.length > 0, refresh],
  ([active], _, clean) => {
    if (!active) return
    const request = new AbortController()
    clean(() => request.abort())
    missing.value = []
    for (const part of ['population', 'streets'] as const) {
      if (part === 'population' ? population.value : streets.value) continue
      expansionData(part, AbortSignal.any([request.signal, AbortSignal.timeout(10000)]))
        .then((data) => {
          if (request.signal.aborted) return
          if (data instanceof Uint16Array) population.value = data
          else streets.value = data
        })
        .catch(() => {
          if (!request.signal.aborted) missing.value.push(part)
        })
    }
  },
  { immediate: true },
)
const coverage = computed(() => population.value && network(population.value, radius.value, points(branches.value)))
const estimates = computed(() => {
  const rows = candidates.value.map((r) => ({
    id: r.id,
    name: r.data.name,
    tentative: r.data.location.evidence === 'candidate',
    area: coverage.value?.reach(points([r])),
  }))
  if (rows.length > 1)
    rows.push({
      id: 'union',
      name: t('All proposals together', 'Всички предложения заедно'),
      tentative: rows.some((r) => r.tentative),
      area: coverage.value?.reach(points(candidates.value)),
    })
  return rows
})

const referenceId = ref('')
const reference = computed(
  () => mapped.value.find((r) => r.id === referenceId.value) ?? branches.value[0] ?? mapped.value[0],
)
const nearest = computed(
  () => reference.value && streets.value && nearestSection(streets.value, reference.value.data.location.point!),
)
const factors = computed(() => [
  t('Shops', 'Магазини'),
  t('Food & drink', 'Заведения'),
  t('Services', 'Услуги'),
  t('Other destinations', 'Други обекти'),
  t('Transit points', 'Спирки и входове'),
  t('Residents', 'Жители'),
])
const focus = ref(-1),
  maxOverlap = ref(25),
  byReach = ref(false),
  query = ref('')
const matches = computed(() => {
  if (!coverage.value || !nearest.value || !streets.value) return []
  return scoutSections(streets.value, nearest.value.section, coverage.value, {
    focus: focus.value,
    maxOverlap: maxOverlap.value,
    byReach: byReach.value,
    query: query.value,
  })
})
const shown = ref(3)
const opened = ref<number>()
watch(matches, () => {
  shown.value = 3
  opened.value = undefined
})

const types = JSON.parse(commercialTypesParam) as string[]
const sale = ref(false),
  kind = ref('Shop'),
  district = ref('')
const selected = computed(() => matches.value.find(({ street }) => street.id === opened.value)?.street)
function open(street: Section) {
  if (opened.value === street.id) {
    opened.value = undefined
    return
  }
  district.value = street.district
  opened.value = street.id
}
watch(
  reference,
  (r) => {
    const source = r?.data.sources.find((s) => commercialKind(s.property_type ?? ''))
    kind.value = commercialKind(source?.property_type ?? '') || 'Shop'
    sale.value = source?.kind === 'sale'
  },
  { immediate: true },
)
const search = computed(
  () =>
    selected.value && {
      street: selected.value,
      sale: sale.value,
      type: kind.value,
      district: district.value.trim(),
      radius: radius.value,
    },
)
const sections = ['mapped', 'district'] as const
const preview = shallowRef<
  Partial<Record<(typeof sections)[number], Awaited<ReturnType<typeof fetchGroup>> | 'failed'>>
>({})
const retry = ref(0)
watch([search, retry], ([s], _, clean) => {
  preview.value = {}
  if (!s) return
  const request = new AbortController()
  const timer = setTimeout(() => {
    for (const group of sections) {
      if (group === 'district' && !s.district) continue
      fetchGroup(s, group === 'district', request.signal)
        .then((result) => {
          if (!request.signal.aborted) preview.value = { ...preview.value, [group]: result }
        })
        .catch(() => {
          if (!request.signal.aborted) preview.value = { ...preview.value, [group]: 'failed' }
        })
    }
  }, 300)
  clean(() => {
    clearTimeout(timer)
    request.abort()
  })
})
const groups = computed(() =>
  sections.map((group) => ({
    unplaced: group === 'district',
    result: preview.value[group],
  })),
)
</script>

<template>
  <section class="reach" :aria-label="t('Expansion', 'Разширяване')">
    <div class="top">
      <h3>{{ t('How many more residents would you reach?', 'Колко допълнителни жители ще обхванете?') }}</h3>
      <label v-if="mapped.length"
        >{{ t('Straight-line radius', 'Радиус по права линия') }}
        <select v-model="radius">
          <option v-for="r in [250, 500, 750]" :key="r" :value="r">{{ metres(r) }}</option>
        </select>
      </label>
    </div>
    <p v-if="!mapped.length">
      {{
        t(
          'Add a pin to a saved site to compare coverage and look for similar streets.',
          'Добавете точка към запазен обект, за да сравните обхвата и да намерите сходни улици.',
        )
      }}
    </p>
    <template v-else>
      <p>
        {{
          t(
            'Choose the branches already serving customers. Each 100 m cell counts once, even where branches overlap.',
            'Изберете действащите обекти. Всяка клетка от 100 м се отчита веднъж дори при припокриване.',
          )
        }}
      </p>
      <div class="branches" role="group" :aria-label="t('Existing branches', 'Действащи обекти')">
        <label v-for="r in mapped" :key="r.id">
          <input type="checkbox" :checked="marked(r)" @change="override.set(r.id, !marked(r))" />
          <span
            >{{ r.data.name
            }}<small v-if="r.data.location.evidence === 'candidate'" class="caution">{{ possible() }}</small></span
          >
        </label>
      </div>
      <small>{{
        t(
          'Changes apply to this comparison only. You can mark an existing branch in its saved site.',
          'Промените важат само за това сравнение. Маркирайте действащите обекти в запазените им данни.',
        )
      }}</small>
      <p v-if="excluded.length" class="caution">
        {{ t('Excluded without a pin', 'Изключени поради липса на точка') }} ·
        {{ excluded.map((r) => r.data.name).join(' · ') }}
      </p>
      <p v-if="missing.length" role="alert">
        {{
          missing.includes('population')
            ? t('Population data unavailable.', 'Данните за населението са недостъпни.')
            : t('Street data unavailable.', 'Данните за улиците са недостъпни.')
        }}
        <button type="button" @click="refresh++">{{ t('Retry', 'Нов опит') }}</button>
      </p>
      <p v-if="!population && !missing.includes('population')" role="status">
        {{ t('Loading residents…', 'Зареждане на населението…') }}
      </p>
      <p v-if="population && !coverage" class="caution">
        {{
          t(
            'A branch extends beyond the population grid. Reduce the radius or remove that branch to compare.',
            'Обект излиза извън покритието на данните. Намалете радиуса или изключете този обект.',
          )
        }}
      </p>
      <template v-if="coverage">
        <div class="total" aria-live="polite">
          <span>{{ t('Existing branches', 'Действащи обекти') }} · {{ branches.length }}</span>
          <strong v-if="branches.length"
            >≈ {{ number(coverage.population) }} {{ t('residents covered', 'жители в обхвата') }}</strong
          >
          <span v-else>{{
            t(
              'All residents count as new until you select a branch.',
              'Без избран обект всички жители се отчитат като нови.',
            )
          }}</span>
        </div>
        <div v-for="r in estimates" :key="r.id" class="estimate">
          <div class="top">
            <b
              >{{ r.name }} <small v-if="r.tentative" class="caution">{{ possible() }}</small></b
            >
            <strong v-if="r.area">+{{ number(r.area.added) }} {{ t('new', 'допълнително') }}</strong>
            <small v-else>{{ t('Incomplete coverage', 'Непълно покритие') }}</small>
          </div>
          <template v-if="r.area">
            <div class="bar" aria-hidden="true">
              <i :style="{ width: (r.area.total ? 100 - r.area.overlap! : 0) + '%' }" />
            </div>
            <small
              >{{ t('Total', 'Общо') }} ≈ {{ number(r.area.total) }} · {{ t('Already covered', 'Вече в обхвата') }}
              {{ number(r.area.shared) }} ({{ percent(r.area.overlap) }})</small
            >
          </template>
        </div>
        <p v-if="!candidates.length">
          {{
            t(
              'Select additional saved sites as proposals to compare with your network.',
              'Изберете и предложения от запазените обекти за сравнение с мрежата си.',
            )
          }}
        </p>
        <small>{{
          t(
            '2021 census estimates using WorldPop. This measures residential proximity only. It cannot predict visits, sales or losses at other branches.',
            'Оценка по преброяване 2021 и WorldPop. Показва близост до жилища. Не прогнозира посещения, продажби или загуби в други обекти.',
          )
        }}</small>

        <h3>{{ t('Find streets like a successful branch', 'Намерете улици като тази на успешен обект') }}</h3>
        <div class="controls">
          <label
            >{{ t('Reference site', 'Обект за сравнение') }}
            <select :value="reference?.id" @change="referenceId = ($event.target as HTMLSelectElement).value">
              <option v-for="r in mapped" :key="r.id" :value="r.id">{{ r.data.name }}</option>
            </select>
          </label>
          <label
            >{{ t('Emphasise', 'Двоен приоритет') }}
            <select v-model="focus">
              <option :value="-1">{{ t('Equal weight', 'Равна тежест') }}</option>
              <option v-for="(label, i) in factors" :key="i" :value="i">{{ label }}</option>
            </select>
          </label>
          <label
            >{{ t('Maximum overlap', 'Максимално припокриване') }}
            <select v-model="maxOverlap" :disabled="!branches.length">
              <option v-for="n in [0, 10, 25, 50, 100]" :key="n" :value="n">{{ n }}%</option>
            </select>
          </label>
          <label
            >{{ t('Order by', 'Подреждане') }}
            <select v-model="byReach">
              <option :value="false">{{ t('Closest match', 'Най-сходни') }}</option>
              <option :value="true">{{ t('Most extra residents', 'Най-много нови жители') }}</option>
            </select>
          </label>
          <label
            >{{ t('Street or district', 'Улица или квартал') }}
            <input v-model="query" type="search" :placeholder="t('All of Sofia', 'Цяла София')" />
          </label>
        </div>
        <p v-if="!streets && !missing.includes('streets')" role="status">
          {{ t('Loading streets…', 'Зареждане на улици…') }}
        </p>
        <p v-else-if="streets && !nearest" class="caution">
          {{
            t(
              'No sampled named street within 200 m. Try another reference.',
              'Няма улица с име в извадката до 200 м. Изберете друг обект.',
            )
          }}
        </p>
        <template v-if="nearest">
          <p>
            {{ t('Nearest sampled section', 'Най-близък участък от извадката') }} ·
            <a :href="expansionMap(nearest.section)" target="_blank" rel="noopener">{{ nearest.section.name }} ↗</a>
            · {{ metres(nearest.metres) }}
            {{
              t(
                'from the pin. Compare the surroundings within 200 m of each section.',
                'от точката. Сравнете обектите и жителите до 200 м от всеки участък.',
              )
            }}
          </p>
          <p v-if="!matches.length">
            {{
              t(
                'No similar section adds residents under these filters. Try a wider search or allow more overlap.',
                'Няма сходен участък с допълнителни жители при тези филтри. Разширете търсенето или увеличете допустимото припокриване.',
              )
            }}
          </p>
          <article v-for="{ street, area } in matches.slice(0, shown)" :key="street.id">
            <div class="top">
              <div>
                <h4>{{ street.name }}</h4>
                <small
                  >{{ street.district || t('District unconfirmed', 'Непотвърден квартал') }} ·
                  {{ street.lat.toFixed(5) }}, {{ street.lng.toFixed(5) }}</small
                >
              </div>
              <div>
                <strong>+{{ number(area.added) }} {{ t('residents', 'жители') }}</strong>
                <small>{{ metres(radius) }} · {{ percent(area.overlap) }} {{ t('overlap', 'припокриване') }}</small>
              </div>
            </div>
            <div class="compare">
              <div v-for="(label, i) in factors" :key="i" :class="{ chosen: focus === i }">
                <small>{{ label }}</small>
                <b>{{ number(street.counts[i]!) }}</b> / {{ number(nearest.section.counts[i]!) }}
              </div>
            </div>
            <small>{{ t('Section / reference · 200 m', 'Участък / образец · 200 м') }}</small>
            <small
              >{{ t('Of these, destinations within 50 m', 'От тях обекти до 50 м') }} ·
              <b>{{ number(street.nearby) }}</b> / {{ number(nearest.section.nearby) }}</small
            >
            <small v-if="street.indoor >= 10 || nearest.section.indoor >= 10" class="caution">{{
              t(
                'Many places inside malls are excluded. Check which doors open onto the street.',
                'Изключени са много обекти в молове. Проверете кои имат вход от улицата.',
              )
            }}</small>
            <div class="actions">
              <button v-if="!example" type="button" class="save-target" @click="$emit('scout', scoutSeed(street))">
                {{ t('Save target street', 'Запази улицата') }}
              </button>
              <button type="button" :aria-expanded="opened === street.id" @click="open(street)">
                {{
                  opened === street.id ? t('Hide listings', 'Скрий обявите') : t('Check listings', 'Провери обявите')
                }}
              </button>
              <a :href="expansionMap(street)" target="_blank" rel="noopener">{{ t('Map', 'Карта') }} ↗</a>
            </div>
            <div v-if="opened === street.id && search" class="offers">
              <div class="controls">
                <label
                  >{{ t('Market', 'Пазар') }}
                  <select v-model="sale">
                    <option :value="false">{{ t('Rent', 'Под наем') }}</option>
                    <option :value="true">{{ t('Buy', 'Продажба') }}</option>
                  </select>
                </label>
                <label
                  >{{ t('Property type', 'Тип имот') }}
                  <select v-model="kind">
                    <option v-for="k in types" :key="k" :value="k">{{ commercialLabel(k) }}</option>
                  </select>
                </label>
                <label
                  >{{ t('District for calls', 'Квартал за обаждания') }}
                  <input
                    v-model="district"
                    type="search"
                    maxlength="80"
                    :placeholder="t('Enter district', 'Въведете квартал')"
                  />
                </label>
              </div>
              <small>{{
                t(
                  'Ads can be approximate or outdated. Verify the unit, entrance and availability. District matches can be anywhere in that district.',
                  'Обявите може да са неточни или остарели. Проверете помещението, входа и наличността. Обявите без точка може да са навсякъде в квартала.',
                )
              }}</small>
              <div class="groups">
                <div v-for="{ unplaced, result } in groups" :key="String(unplaced)">
                  <b>{{
                    unplaced
                      ? t('No pin · call list', 'Без точка · за обаждане')
                      : t('Pins within ', 'Точки до ') + metres(radius)
                  }}</b>
                  <small v-if="unplaced && !search.district">{{
                    t(
                      'Enter the advertised district to check listings without pins.',
                      'Въведете квартала от обявите без точка.',
                    )
                  }}</small>
                  <template v-else>
                    <p v-if="result === 'failed'" role="alert">
                      {{ t('Unavailable', 'Недостъпно') }}
                      <button type="button" @click="retry++">{{ t('Retry', 'Нов опит') }}</button>
                    </p>
                    <small v-else-if="!result" role="status">{{ t('Checking…', 'Проверка…') }}</small>
                    <template v-else>
                      <small v-if="!result.matches.length">{{
                        t('No matching ads in the preview.', 'Няма съвпадения в извадката.')
                      }}</small>
                      <a
                        v-for="{ offer, metres: gap, confirmed } in result.matches"
                        :key="key(offer)"
                        class="offer"
                        :href="inventoryUrl(search, unplaced, offer)"
                        target="_blank"
                        rel="noopener"
                      >
                        {{ rentLabel(offer, sale) }} · {{ areaLabel(offer) || '—' }} ↗
                        <small
                          >{{ portalName(offer.source) }} #{{ offer.offer_id }} ·
                          {{ observationDate(offer.scraped_at) }}</small
                        >
                        <small v-if="gap !== null"
                          >{{ metres(gap) }} ·
                          {{ confirmed ? t('Unit confirmed', 'Потвърдено помещение') : possible() }}</small
                        >
                      </a>
                      <small v-if="result.more">{{ t('Limited preview', 'Ограничена извадка') }}</small>
                    </template>
                    <a :href="inventoryUrl(search, unplaced)" target="_blank" rel="noopener"
                      >{{ t('Open filtered listings', 'Отвори филтрираните обяви') }} ↗</a
                    >
                  </template>
                </div>
              </div>
            </div>
          </article>
          <button v-if="matches.length > shown" type="button" @click="shown += 3">
            {{ t('Show more streets', 'Още улици') }}
          </button>
        </template>
      </template>
      <details>
        <summary>{{ t('How we compare streets and reach', 'Как сравняваме улиците и обхвата') }}</summary>
        <p>
          {{
            t(
              'We count the centre of each 100 m cell inside the radius. The standard site report spreads population evenly across 1 km cells, so estimates can differ. These circles ignore walking barriers.',
              'Броим клетките от 100 м с център в радиуса. Основният доклад разпределя населението равномерно в клетки от 1 км и оценките може да се различават. Кръговете не отчитат препятствията по пътя.',
            )
          }}
        </p>
        <p>
          {{
            t(
              'We sample named streets near mapped destinations. We compare six counts within 200 m by average relative difference, doubling the selected factor. The list includes up to 30 similar streets at least 500 m from the reference, with at least one additional resident. Missing shops and stops can change these comparisons. Check the actual frontage on foot.',
              'Извадката включва улици с имена близо до нанесени обекти. Сравняваме шест показателя до 200 м по средна относителна разлика с двойна тежест на избрания. Показваме до 30 сходни улици на поне 500 м от образеца с поне един допълнителен жител. Липсващи обекти и спирки променят резултатите. Проверете на място.',
            )
          }}
        </p>
        <a href="/intelligence/expansion.json" download>{{ t('Street sample', 'Извадка от улици') }}</a> ·
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener"
          >© OpenStreetMap contributors · ODbL 1.0</a
        >
        · 26.12.2026
        <p>
          <a href="/intelligence/grids.json" target="_blank" rel="noopener">Eurostat © EU 2026</a> ·
          <a href="https://doi.org/10.5258/SOTON/WP00839" target="_blank" rel="noopener"
            >WorldPop R2025A · CC BY 4.0</a
          >
          ·
          {{
            t(
              'Reweighted census. Eurostat is not responsible for this analysis.',
              'Преразпределени данни от преброяването. Евростат не носи отговорност за този анализ.',
            )
          }}
        </p>
      </details>
    </template>
  </section>
</template>

<style scoped>
.reach {
  min-width: 0;
  color: var(--color-text, #f4eee9);
  font:
    14px/1.45 system-ui,
    sans-serif;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
  --edge: #524841;
  --muted: #c9bfb7;
  --new: #89debd;
}
.reach h3,
.reach h4 {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
  letter-spacing: normal;
}
.reach > h3 {
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid var(--edge);
}
.reach h4 {
  font-size: 16px;
}
.reach p {
  font-size: 13px;
  margin: 9px 0;
  color: var(--muted);
}
.reach small {
  display: block;
  font:
    12px/1.5 system-ui,
    sans-serif;
  color: var(--muted);
  margin: 2px 0;
}
.reach strong {
  color: var(--new);
  font-size: 16px;
  letter-spacing: normal;
  font-weight: 650;
}
.reach .caution {
  color: #ffd69f;
}
.top,
.actions,
.total {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}
.branches,
.controls,
.compare,
.groups {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(158px, 100%), 1fr));
  gap: 8px;
  margin: 10px 0;
}
.branches {
  max-height: 210px;
  overflow: auto;
}
.branches label {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid var(--edge);
  background: #26221f;
  border-radius: 8px;
  padding: 8px;
  cursor: pointer;
}
.branches input {
  width: 17px;
  height: 17px;
  flex-shrink: 0;
  accent-color: #ffad8b;
}
.branches label:has(:checked) {
  background: #433126;
  border-color: #c2876b;
}
.reach label {
  font-size: 13px;
  min-width: 0;
}
.reach select,
.reach input[type='search'] {
  box-sizing: border-box;
  display: block;
  width: 100%;
  margin-top: 4px;
  padding: 8px 10px;
  min-height: 40px;
  border-radius: 8px;
  border: 1px solid var(--edge);
  font-size: 14px;
  color: inherit;
  background: #211e1a;
  color-scheme: dark;
}
.reach select:disabled {
  opacity: 0.55;
}
.reach button,
.reach a {
  cursor: pointer;
  color: #ffb99b;
}
.reach a:hover {
  text-decoration: underline;
}
.reach button {
  border: 1px solid #6b5c53;
  border-radius: 8px;
  background: #302822;
  padding: 9px 12px;
  color: inherit;
  min-height: 40px;
  font-size: 13px;
}
.reach button:hover,
.reach select:hover {
  border-color: #ffb99b;
}
.actions {
  justify-content: start;
  margin-top: 12px;
}
.actions a {
  padding: 8px;
}
.actions .save-target {
  background: #ffb99b;
  color: #281c17;
  font-weight: 650;
  border-color: #ffb99b;
}
.total {
  background: #1d302b;
  padding: 12px;
  margin: 14px 0 4px;
  border-radius: 10px;
}
.estimate {
  padding: 9px 0;
}
.bar {
  margin: 6px 0;
  height: 7px;
  background: #625851;
  border-radius: 5px;
  overflow: hidden;
}
.bar i {
  height: 100%;
  display: block;
  background: var(--new);
}
.reach article {
  margin: 12px 0;
  padding: 14px;
  border: 1px solid var(--edge);
  border-radius: 11px;
  background: #29241f;
}
.compare {
  grid-template-columns: repeat(auto-fit, minmax(min(112px, 100%), 1fr));
  gap: 5px;
  margin: 11px 0 4px;
}
.compare > div {
  background: #211e1b;
  color: var(--muted);
  padding: 6px 9px;
  border-radius: 7px;
}
.compare b {
  color: #f6f1ed;
}
.compare .chosen {
  box-shadow: inset 0 0 0 1px #e6a98a;
}
.offers,
.reach details {
  margin-top: 16px;
  border-top: 1px solid var(--edge);
  padding-top: 6px;
}
.groups {
  grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr));
  gap: 12px;
}
.groups > div {
  min-width: 0;
  padding: 10px;
  background: #211e1b;
  border-radius: 7px;
}
.groups a {
  display: block;
  margin-top: 8px;
  font-size: 13px;
}
.groups .offer {
  padding-bottom: 6px;
  border-bottom: 1px solid var(--edge);
  text-decoration: none;
}
.reach details {
  font-size: 12px;
}
.reach summary {
  font-size: 13px;
  cursor: pointer;
  padding: 9px 0;
  color: #ffb99b;
}
@media (max-width: 530px) {
  .reach article {
    padding: 10px;
  }
  .reach button,
  .reach select,
  .reach input[type='search'] {
    min-height: 44px;
  }
  .reach input[type='search'],
  .reach select {
    font-size: 16px;
  }
  .top label {
    width: 100%;
  }
}
</style>
