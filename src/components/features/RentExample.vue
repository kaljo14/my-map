<script setup lang="ts">
import { computed, ref } from 'vue'
import { lang, regionalLocale } from '@/language'
import { wording as w } from '@/composables/businessEvidence'
import { coffeeExample, economics, recurring } from '../sites/economics'

const { reference, candidate, plan } = coffeeExample()
const margin = ref(Number(plan.contribution))
const extraSales = ref(Number(plan.lift))
const referenceRent = recurring(reference.costs)!
const candidateRent = recurring(candidate.costs)!
const result = computed(() =>
  economics(candidate, reference, {
    ...plan,
    contribution: String(margin.value),
    lift: String(extraSales.value),
  }),
)
const required = computed(() => result.value.extra!.low)
const premium = computed(() => result.value.premium!.low)
const offer = computed(() => result.value.offer!.low)
const reduction = computed(() => result.value.savings!.low)
const covered = computed(() => offer.value - referenceRent)
const number = (n: number) =>
  n.toLocaleString(regionalLocale.value, { maximumFractionDigits: 2 })
const euros = (n: number) =>
  lang.value === 'bg' ? number(n) + ' €' : '€' + number(n)
function reset() {
  margin.value = Number(plan.contribution)
  extraSales.value = Number(plan.lift)
}
</script>
<template>
  <article class="rent-example" aria-labelledby="rent-example-title">
    <div class="top">
      <span>{{ w('Café example', 'Пример с кафене') }}</span>
      <button type="button" @click="reset">{{ w('Reset', 'Отначало') }}</button>
    </div>
    <h3 id="rent-example-title">
      {{
        w(
          'Is the corner worth another €650 a month?',
          'Струва ли си да платите още 650 € на месец за ъгловия обект?',
        )
      }}
    </h3>
    <p>
      {{ w('Rent and fees come to', 'Наемът и таксите са') }}
      <strong>{{ euros(referenceRent) }}</strong>
      {{ w('for a kiosk and', 'за павилион и') }}
      <strong>{{ euros(candidateRent) }}</strong>
      {{
        w(
          'for the corner café. Both trade 26 days a month.',
          'за ъгловото кафене. И двата обекта работят 26 дни месечно.',
        )
      }}
    </p>
    <div class="control">
      <label for="coffee-contribution">{{
        w(
          'Left per sale after variable costs',
          'Остатък от продажба след променливите разходи',
        )
      }}</label>
      <b>{{ euros(margin) }}</b>
      <input
        id="coffee-contribution"
        v-model.number="margin"
        :aria-valuetext="euros(margin)"
        type="range"
        min="2.5"
        max="10"
        step="0.25"
      />
    </div>
    <div class="control">
      <label for="coffee-extra">{{
        w(
          'Extra sales you expect per day',
          'Очаквани допълнителни продажби на ден',
        )
      }}</label>
      <b>{{ extraSales }}</b>
      <input
        id="coffee-extra"
        v-model.number="extraSales"
        type="range"
        min="0"
        :max="plan.capacity"
        step="1"
        aria-describedby="coffee-capacity"
      />
    </div>
    <small id="coffee-capacity">{{
      w(
        'The team can handle four extra sales a day.',
        'Екипът може да обслужи още четири продажби на ден.',
      )
    }}</small>
    <div class="outcome" aria-live="polite" aria-atomic="true">
      <div class="breakdown">
        <span>{{
          w('Extra sales needed per day', 'Нужни допълнителни продажби на ден')
        }}</span>
        <strong>{{ number(required) }}</strong>
      </div>
      <small
        >{{ euros(premium) }} ÷ {{ euros(margin) }} ÷ {{ plan.days }} ≈
        {{ number(required) }}</small
      >
      <div class="meter" aria-hidden="true">
        <div
          :style="{ width: Math.min(100, (100 * covered) / premium) + '%' }"
        ></div>
      </div>
      <p>
        {{ extraSales }} × {{ euros(margin) }} × {{ plan.days }} =
        <strong>{{ euros(covered) }}</strong>
        {{
          w(
            'towards the monthly difference.',
            'за покриване на месечната разлика.',
          )
        }}
      </p>
      <p v-if="reduction > 0" class="message">
        {{ w('Negotiate a reduction of', 'Поискайте намаление с') }}
        <strong>{{ euros(reduction) }}</strong
        >. {{ w('At', 'При') }} <strong>{{ euros(offer) }}</strong>
        {{
          w(
            'including fees, the corner matches the kiosk.',
            'с таксите ъгловият обект се изравнява с павилиона.',
          )
        }}
      </p>
      <p v-else-if="reduction === 0" class="message good">
        {{
          w(
            'The extra sales exactly cover the higher monthly cost.',
            'Допълнителните продажби покриват точно разликата в месечните разходи.',
          )
        }}
      </p>
      <p v-else class="message good">
        {{
          w(
            'The extra sales cover the difference with',
            'Допълнителните продажби покриват разликата и остават',
          )
        }}
        <strong>{{ euros(-reduction) }}</strong>
        {{ w('left each month.', 'на месец.') }}
      </p>
    </div>
    <small>{{
      w(
        'This example assumes equal margins and other costs. Check your budget separately. No inputs are saved.',
        'Примерът приема еднакъв марж и еднакви други разходи. Проверете бюджета си отделно. Въведеното тук не се запазва.',
      )
    }}</small>
  </article>
</template>
<style scoped>
.rent-example {
  background: linear-gradient(145deg, #241e1a, #141416 47%);
  border: 1px solid #473932;
  border-radius: 20px;
  padding: clamp(18px, 3vw, 32px);
  font-size: 15px;
  line-height: 1.55;
  color: #cec7c0;
  min-width: 0;
  font-variant-numeric: tabular-nums;
}
.top,
.breakdown {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.top span {
  text-transform: uppercase;
  letter-spacing: 0.13em;
  font-weight: 650;
  font-size: 12px;
  color: #ffad7b;
}
.top button {
  font: inherit;
  font-size: 14px;
  cursor: pointer;
  background: transparent;
  color: #e3d6c9;
  border: 1px solid #574c44;
  padding: 5px 12px;
  border-radius: 20px;
}
.top button:hover {
  border-color: #f6aa82;
}
.rent-example h3 {
  font:
    700 clamp(21px, 2.1vw, 28px)/1.2 'DM Sans',
    system-ui,
    sans-serif;
  letter-spacing: -0.02em;
  color: #faf3ea;
  margin: 18px 0 10px;
}
.rent-example p {
  margin: 0;
}
.rent-example strong,
.control label,
.breakdown {
  color: #f8f2ea;
}
.control {
  margin-top: 16px;
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: 2px 10px;
}
.control input {
  grid-column: 1/-1;
  width: 100%;
  height: 28px;
  cursor: pointer;
  accent-color: #ed935d;
  margin: 0;
}
.control b {
  color: #ffb787;
  font-size: 18px;
}
.rent-example small {
  display: block;
  font-size: 13px;
  line-height: 1.5;
  color: #b9b2ab;
}
.outcome {
  padding: 16px 0;
  margin: 16px 0;
  border-block: 1px solid #3c3530;
}
.breakdown {
  font-size: 16px;
  font-weight: 550;
}
.breakdown strong {
  font-size: 29px;
  line-height: 1.3;
}
.meter {
  margin: 14px 0 8px;
  height: 7px;
  background: #403a38;
  border-radius: 8px;
  overflow: hidden;
}
.meter div {
  height: 100%;
  background: #eda170;
}
.outcome .message {
  margin-top: 12px;
  color: #ffbf91;
}
.outcome .good {
  color: #a7e4c1;
}
</style>
