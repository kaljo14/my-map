<script setup lang="ts">
import { computed } from 'vue'
import { wording as w } from '@/composables/businessEvidence'
import { regionalLocale } from '@/language'
import { type Plan, validAmount, validPlan } from './plan'
import { units, economics, type Range } from './decision'
import type { SiteRow } from './site'

const props = defineProps<{ rows: SiteRow[]; reference: SiteRow }>()
const plan = defineModel<Plan>({ required: true })
const monthly = computed(() => plan.value.profile === 'gym')
const transactions = computed(
  () => !['warehouse', 'office'].includes(plan.value.profile),
)
const unit = computed(() => units(plan.value.profile))
const fields = computed(() => {
  const list: {
    id:
      | 'contribution'
      | 'days'
      | 'volume'
      | 'overhead'
      | 'lift'
      | 'capacity'
      | 'lowExtras'
      | 'highExtras'
    label: string
    positive?: boolean
  }[] = []
  if (transactions.value) {
    list.push({
      id: 'contribution',
      label: monthly.value
        ? w('Contribution per member (€ / month)', 'Принос на член (€ / месец)')
        : plan.value.profile === 'salon'
          ? w('Contribution per booking (€)', 'Принос на час (€)')
          : w('Contribution per sale (€)', 'Принос на продажба (€)'),
      positive: true,
    })
    if (!monthly.value)
      list.push({
        id: 'days',
        label: w('Trading days / month', 'Работни дни / месец'),
      })
    if (props.rows.length > 1)
      list.push(
        {
          id: 'lift',
          label:
            w('Expected extra', 'Очаквани допълнителни') + ' · ' + unit.value,
        },
        {
          id: 'capacity',
          label: w('Spare capacity', 'Свободен капацитет') + ' · ' + unit.value,
        },
      )
    list.push(
      {
        id: 'overhead',
        label: w(
          'Other shared fixed costs (€ / month)',
          'Други общи постоянни разходи (€ / месец)',
        ),
      },
      { id: 'volume', label: w('Target', 'Цел') + ' · ' + unit.value },
    )
  }
  if (
    props.rows.some((r) => !r.data.costs.extras) ||
    plan.value.lowExtras ||
    plan.value.highExtras
  )
    list.push(
      {
        id: 'lowExtras',
        label: w(
          'Unknown fees, low (€ / month)',
          'Неизвестни такси, минимум (€ / месец)',
        ),
      },
      {
        id: 'highExtras',
        label: w(
          'Unknown fees, high (€ / month)',
          'Неизвестни такси, максимум (€ / месец)',
        ),
      },
    )
  return list
})
const estimates = computed(() =>
  props.rows.map((r) => ({
    row: r,
    value: economics(r.data, props.reference.data, plan.value),
  })),
)
function numeric(n: number) {
  return n.toLocaleString(regionalLocale.value, { maximumFractionDigits: 2 })
}
function money(n: number) {
  return '€' + numeric(n)
}
function span(r: Range, format = money) {
  return format(r.low) + (r.low === r.high ? '' : ' – ' + format(r.high))
}
function quantity(n: number) {
  return n > 0 && n < 0.01 ? '< 0.01' : numeric(n)
}
</script>
<template>
  <div class="rent-test">
    <p v-if="transactions">
      {{
        w(
          'Contribution is revenue left after variable costs. Use the same VAT basis across all inputs. Enter common fixed costs, including staff, for whole-business break-even. Enter 0 only if none.',
          'Приносът е приходът след променливите разходи. Използвайте еднаква база за ДДС. За праг на рентабилност въведете общите постоянни разходи, включително персонал. Въведете 0 само ако няма такива.',
        )
      }}
    </p>
    <p v-else>
      {{
        w(
          'Compare monthly occupancy costs against your limit. Keep staffing, logistics and other estimates separate unless you include them below.',
          'Сравнете месечните разходи за помещението с лимита. Прогнозите за персонал и логистика са отделни, освен ако не ги включите по-долу.',
        )
      }}
    </p>
    <div class="inputs">
      <label v-for="field in fields" :key="field.id"
        >{{ field.label }}
        <input
          v-model.trim="plan[field.id]"
          :maxlength="field.id === 'days' ? 2 : 12"
          :inputmode="field.id === 'days' ? 'numeric' : 'decimal'"
          :aria-invalid="
            field.id === 'days'
              ? !!plan.days && !/^(?:[1-9]|[12]\d|3[01])$/.test(plan.days)
              : !validAmount(plan[field.id], field.positive)
          "
        />
      </label>
    </div>
    <p v-if="!validPlan(plan)" role="alert">
      {{
        w(
          'Use 1–31 trading days, positive contribution and non-negative costs. The low fee cannot exceed the high fee.',
          'Въведете 1–31 работни дни, положителен принос и неотрицателни разходи. Минималната такса не може да превишава максималната.',
        )
      }}
    </p>
    <label class="include"
      ><input v-model="plan.includeEstimate" type="checkbox" />
      {{
        w(
          'Include the saved “Other monthly estimate” for each site. Enter it separately from shared costs.',
          'Включи „Други прогнозни месечни разходи“ за всеки обект. Въведете ги отделно от общите разходи.',
        )
      }}
    </label>
    <p v-if="rows.some((r) => !r.data.costs.extras)">
      {{
        w(
          'For missing fees, enter both limits to see a scenario. Known charges always take precedence.',
          'При липсващи такси въведете двете граници за сценарий. Известните такси имат предимство.',
        )
      }}
    </p>
    <p v-if="transactions && (!plan.contribution || (!monthly && !plan.days))">
      {{
        w(
          'Enter contribution and, for daily volumes, trading days to see the required volume.',
          'Въведете принос и при дневни обеми работни дни, за да видите необходимия обем.',
        )
      }}
    </p>
    <div v-if="validPlan(plan)" class="results">
      <article v-for="{ row, value } in estimates" :key="row.id">
        <h3>{{ row.data.name }}</h3>
        <small v-if="row.id === reference.id && rows.length > 1">{{
          w('Reference site', 'Базов обект')
        }}</small>
        <p v-if="value.rangeOnly && value.cost" class="warn">
          {{
            w(
              'Estimated fees · confirm before deciding',
              'Прогнозни такси · проверете преди решение',
            )
          }}
        </p>
        <dl>
          <dt>{{ w('Rent + fees / month', 'Наем и такси / месец') }}</dt>
          <dd>{{ value.cost ? span(value.cost) : '—' }}</dd>
          <template v-if="value.excess">
            <dt>{{ w('Cost minus budget', 'Разход минус бюджет') }}</dt>
            <dd>{{ span(value.excess) }}</dd>
          </template>
          <template v-if="value.premium">
            <dt>{{ w('Monthly difference', 'Месечна разлика') }}</dt>
            <dd>{{ span(value.premium) }}</dd>
          </template>
          <template v-if="value.extra">
            <dt>
              {{ w('Extra volume needed', 'Допълнително нужни') }} · {{ unit }}
            </dt>
            <dd class="key-number">{{ span(value.extra, quantity) }}</dd>
          </template>
          <template v-if="value.offer">
            <dt>
              {{
                w(
                  'Rent + fees to match reference at expected extra volume',
                  'Наем и такси за изравняване с базата при очаквания допълнителен обем',
                )
              }}
            </dt>
            <dd>{{ span(value.offer) }}</dd>
          </template>
          <template v-if="value.savings && value.savings.high > 0">
            <dt>
              {{
                w(
                  'Reduction needed to match reference',
                  'Нужно намаление за изравняване',
                )
              }}
            </dt>
            <dd class="warn">
              {{
                span({
                  low: Math.max(0, value.savings.low),
                  high: value.savings.high,
                })
              }}
            </dd>
          </template>
          <template v-if="value.breakEven">
            <dt>
              {{ w('Operating break-even', 'Праг на рентабилност') }} ·
              {{ unit }}
            </dt>
            <dd class="key-number">{{ span(value.breakEven, quantity) }}</dd>
          </template>
          <template v-if="value.limit !== undefined">
            <dt>
              {{
                w(
                  'Rent + fees supported by target volume',
                  'Наем и такси при целевия обем',
                )
              }}
            </dt>
            <dd>
              {{
                value.limit < 0
                  ? w(
                      'Fixed costs exceed contribution',
                      'Разходите надхвърлят приноса',
                    )
                  : money(value.limit)
              }}
            </dd>
          </template>
        </dl>
        <p v-if="!value.cost">
          {{
            w(
              'Enter rent and fees, or set a fee range.',
              'Въведете наем и такси или диапазон за таксите.',
            )
          }}
        </p>
        <p
          v-if="
            row.data.costs.vat === 'unknown' ||
            row.data.costs.vat !== reference.data.costs.vat
          "
        >
          {{
            w(
              'Check VAT. A premium needs matching, known terms.',
              'Проверете ДДС. Разлика се изчислява само при еднакви известни условия.',
            )
          }}
        </p>
        <p v-if="plan.includeEstimate && !row.data.costs.estimate">
          {{
            w(
              'Missing site-specific estimate.',
              'Липсва прогнозата за този обект.',
            )
          }}
        </p>
        <p v-if="row.id !== reference.id && !value.premium">
          {{
            w(
              'Comparison incomplete. Check this site and the reference.',
              'Непълно сравнение. Проверете обекта и базата.',
            )
          }}
        </p>
        <p v-if="value.overCapacity" class="warn">
          {{
            w(
              'Required volume exceeds spare capacity.',
              'Нужният обем надхвърля свободния капацитет.',
            )
          }}
        </p>
        <p v-if="value.offer && value.capped" class="warn">
          {{
            w(
              'The offer calculation caps expected extra volume at spare capacity.',
              'При изчисляване на офертата допълнителният обем е ограничен до свободния капацитет.',
            )
          }}
        </p>
        <details v-if="value.sensitivity?.length">
          <summary>
            {{
              w(
                'If contribution changes by 20%',
                'При промяна на приноса с 20%',
              )
            }}
          </summary>
          <small
            >{{
              value.extra
                ? w('Extra volume', 'Допълнителен обем')
                : w('Operating break-even', 'Праг на рентабилност')
            }}
            · {{ unit }}</small
          >
          <div class="sensitivity">
            <div v-for="s in value.sensitivity" :key="s.factor">
              <small>{{
                s.factor === 1
                  ? w('Base', 'База')
                  : s.factor < 1
                    ? '−20%'
                    : '+20%'
              }}</small
              ><b>{{ span(s.units, quantity) }}</b>
            </div>
          </div>
        </details>
      </article>
    </div>
    <details>
      <summary>
        {{ w('How the limits work', 'Как се изчисляват лимитите') }}
      </summary>
      <p>
        {{
          w(
            'The monthly difference includes rent, mandatory fees and any selected site estimates. Shared costs cancel out. Upfront costs stay separate. Extra volume divides a positive difference by contribution and trading days, or by monthly contribution for memberships.',
            'Месечната разлика включва наем, задължителни такси и избрани прогнози за обекта. Общите разходи се компенсират. Началните разходи са отделни. Положителната разлика се дели на приноса и работните дни или на месечния принос при членства.',
          )
        }}
      </p>
      <p>
        {{
          w(
            'The offer that matches the reference adds the expected extra contribution to its cost and deducts any site-specific estimate. The target limit uses total volume less fixed costs. Both are scenarios at equal margins, subject to your separate budget. Volumes are averages.',
            'Офертата за изравняване добавя очаквания допълнителен принос към разходите за базата и изважда прогнозата за обекта. Целевият лимит използва общия принос минус постоянните разходи. Това са сценарии при еднакъв марж. Бюджетът се проверява отделно. Обемите са средни.',
          )
        }}
      </p>
    </details>
  </div>
</template>
<style scoped>
.rent-test {
  display: grid;
  gap: 14px;
  min-width: 0;
}
.inputs,
.results {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
  gap: 12px;
  align-items: end;
}
.results {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
  align-items: start;
}
.inputs label {
  display: grid;
  gap: 6px;
  min-width: 0;
  font-size: 13px;
  color: var(--color-muted-light);
}
.inputs input {
  width: 100%;
  min-width: 0;
}
.include {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 13px;
}
article {
  border: 1px solid var(--line);
  border-radius: 11px;
  padding: 14px;
  min-width: 0;
  overflow-wrap: anywhere;
}
article h3 {
  font-size: 16px;
}
dl {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr);
  gap: 10px 6px;
  font-size: 13px;
  align-items: center;
  margin: 14px 0;
}
dt {
  color: var(--color-muted-light);
}
dd {
  margin: 0;
  text-align: right;
  font-size: 15px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.key-number {
  color: #8edab9;
  font-size: 21px;
}
.sensitivity {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  margin-top: 8px;
}
.sensitivity > div {
  display: grid;
  gap: 4px;
  background: #ffffff06;
  padding: 9px;
  border-radius: 6px;
}
.rent-test article .warn {
  color: #ffc99a;
}
.rent-test p {
  line-height: 1.55;
  font-size: 13px;
}
.rent-test [aria-invalid='true'] {
  border-color: #ffb193;
}
</style>
