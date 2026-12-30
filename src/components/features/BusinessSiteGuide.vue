<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { lang } from '@/language'
import { wording as w } from '@/composables/businessEvidence'
import { siteGuideTopics } from '@/composables/siteGuide'
import RentExample from './RentExample.vue'

const topics = computed(() => siteGuideTopics(lang.value))
const guide = ref<HTMLElement>()
let frame = 0

// A link from a comparison opens the relevant calculation, including when
// the browser tried to follow the fragment before Vue mounted the page.
function followFragment() {
  cancelAnimationFrame(frame)
  const id = window.location.hash.slice(1)
  if (!id) return
  const target = document.getElementById(id)
  if (!target || (!guide.value?.contains(target) && id !== 'how-it-works'))
    return
  if (target instanceof HTMLDetailsElement) target.open = true
  frame = requestAnimationFrame(() => {
    target.scrollIntoView({ block: 'start', behavior: 'instant' })
    if (target instanceof HTMLDetailsElement)
      target.querySelector('summary')?.focus({ preventScroll: true })
  })
}
onMounted(() => {
  followFragment()
  window.addEventListener('hashchange', followFragment)
})
onUnmounted(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('hashchange', followFragment)
})
</script>
<template>
  <section
    id="site-selection"
    ref="guide"
    class="site-guide"
    :lang="lang"
    aria-labelledby="site-guide-title"
  >
    <div class="guide-inner">
      <div class="guide-intro">
        <div>
          <span class="kicker">{{
            w('How it works · Business', 'Как работи · Бизнес')
          }}</span>
          <h2 id="site-guide-title">
            {{ w('Choosing a business location', 'Избор на място за бизнес') }}
          </h2>
          <p>
            {{
              w(
                'Save a listing or add a site, even without an exact address. In Saved sites, select up to five locations and choose Analyse sites. Start with the one you want to compare the others against.',
                'Запазете обява или добавете обект, дори без точен адрес. В „Запазени локации“ изберете до пет обекта и натиснете „Анализ на обектите“. Започнете с този, с който искате да сравните останалите.',
              )
            }}
          </p>
        </div>
        <div class="try">
          <a href="/business/sites"
            >{{ w('Open Saved sites', 'Към запазените локации') }}
            <span aria-hidden="true">→</span></a
          >
          <span>{{
            w(
              'No listings yet? Choose “Try a sample comparison”.',
              'Още нямате обяви? Изберете „Примерно сравнение“.',
            )
          }}</span>
          <a class="skip-example" href="#site-answers"
            >{{ w('Jump to the explanations', 'Към обясненията') }} ↓</a
          >
        </div>
      </div>
      <div class="guide-grid">
        <RentExample />
        <div class="topics">
          <h3 id="site-answers">
            {{ w('What each result means', 'Какво означава всеки резултат') }}
          </h3>
          <details
            v-for="topic in topics"
            :key="topic.id"
            :id="'site-' + topic.id"
          >
            <summary>
              <span
                ><small>{{ topic.where }}</small
                >{{ topic.title }}</span
              >
              <span class="plus" aria-hidden="true"></span>
            </summary>
            <div class="explanation">
              <p>{{ topic.use }}</p>
              <h4>{{ w('How it works', 'Как работи') }}</h4>
              <p>{{ topic.method }}</p>
              <p class="example">
                <strong>{{ w('Example', 'Пример') }}</strong>
                {{ topic.example }}
              </p>
            </div>
          </details>
        </div>
      </div>
      <p class="source">
        {{
          w(
            'Hours and routes use a 26 December 2026 snapshot of',
            'Работното време и маршрутите използват данни от 26 декември 2026 г. от',
          )
        }}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          >OpenStreetMap</a
        >.
        {{
          w(
            'Resident estimates use the 2021 census, with WorldPop weights for Expansion. Check the entrance and opening hours in person. Use actual sales to test your assumptions.',
            'Оценките на населението използват преброяването от 2021 г. и разпределение от WorldPop за „Разширяване“. Проверете входа и работното време на място. Сверете предположенията си с реални продажби.',
          )
        }}
      </p>
    </div>
  </section>
</template>
<style scoped>
.site-guide {
  position: relative;
  z-index: 1;
  scroll-margin-top: var(--guide-offset, 100px);
  padding: 64px 32px;
  background: linear-gradient(112deg, #15120fee, #0d0e12f5 45%);
  border-block: 1px solid var(--border2);
  color: var(--text);
  font-family: 'DM Sans', system-ui, sans-serif;
}
.guide-inner {
  max-width: 1160px;
  margin: 0 auto;
}
.guide-intro {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 26px;
  margin-bottom: 32px;
}
.kicker {
  display: block;
  font-size: 12px;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  font-weight: 650;
  color: #ffad7b;
  margin-bottom: 12px;
}
h2,
h3,
h4,
p {
  margin: 0;
}
h2 {
  font:
    750 clamp(28px, 3.8vw, 46px)/1.08 'Syne',
    'DM Sans',
    system-ui,
    sans-serif;
  letter-spacing: -0.03em;
}
.guide-intro p {
  line-height: 1.55;
  font-size: 16px;
  max-width: 710px;
  color: #c9c4bf;
  margin-top: 12px;
}
.try {
  display: grid;
  justify-items: start;
  gap: 9px;
  max-width: 255px;
  flex-shrink: 0;
  color: #c9c4bf;
  font-size: 14px;
  line-height: 1.4;
}
.try a {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  color: #1a110b;
  background: #ffa873;
  border-radius: 9px;
  font-size: 15px;
  line-height: 1.25;
  font-weight: 700;
  padding: 13px 17px;
  text-decoration: none;
}
.try a:hover {
  background: #ffc49c;
}
.try a.skip-example {
  display: none;
  padding: 6px 0;
  background: transparent;
  color: #ffb991;
  text-decoration: underline;
  text-underline-offset: 4px;
}
.guide-grid {
  display: grid;
  gap: clamp(28px, 5vw, 68px);
  grid-template-columns: minmax(0, 0.87fr) minmax(0, 1.13fr);
  align-items: start;
}
.topics h3 {
  font-size: 21px;
  font-weight: 650;
  line-height: 1.3;
  letter-spacing: -0.01em;
  margin-bottom: 15px;
}
details {
  scroll-margin-top: 164px;
  border-top: 1px solid #393635;
}
details:last-child {
  border-bottom: 1px solid #393635;
}
summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  cursor: pointer;
  padding: 12px 0;
  list-style: none;
  font-size: 16px;
  line-height: 1.4;
  font-weight: 550;
}
summary::-webkit-details-marker {
  display: none;
}
summary small {
  display: block;
  font-size: 12px;
  letter-spacing: 0.045em;
  font-weight: 550;
  color: #f2ad83;
  margin-bottom: 1px;
}
summary:hover,
details[open] summary {
  color: #ffd2af;
}
.plus {
  display: grid;
  place-items: center;
  flex: none;
  width: 24px;
  height: 24px;
}
.plus::before,
.plus::after {
  content: '';
  grid-area: 1/1;
  width: 13px;
  height: 2px;
  background: #ffb584;
}
.plus::after {
  transform: rotate(90deg);
}
details[open] .plus::after {
  display: none;
}
.explanation {
  font-size: 15px;
  line-height: 1.6;
  color: #d4d0cc;
  padding: 0 10px 18px 0;
}
h4 {
  font-weight: 650;
  color: #fcf4ec;
  font-size: 15px;
  margin-top: 12px;
}
.example {
  background: #ffffff08;
  border-left: 2px solid #e89c69;
  padding: 10px 14px;
  margin-top: 13px;
}
.example strong {
  color: #ffc49c;
  margin-right: 6px;
}
.source {
  border-top: 1px solid var(--border2);
  padding-top: 18px;
  margin-top: 28px;
  color: #b1aea9;
  font-size: 14px;
  line-height: 1.55;
}
.source a {
  color: #ffb991;
  text-decoration: underline;
}
.site-guide :deep(:focus-visible) {
  outline: 2px solid #ffc397;
  outline-offset: 4px;
}
.site-guide summary:focus-visible {
  outline-offset: -2px;
  padding-inline: 8px;
}
@media (min-width: 901px) and (min-height: 880px) {
  .guide-grid .rent-example {
    position: sticky;
    top: var(--guide-offset, 104px);
  }
}
@media (max-width: 900px) {
  .try a.skip-example {
    display: inline-block;
  }
  #site-answers {
    scroll-margin-top: var(--guide-offset, 88px);
  }
  .site-guide {
    padding: 40px 20px;
    scroll-margin-top: var(--guide-offset, 76px);
  }
  .guide-intro {
    align-items: start;
    flex-direction: column;
    gap: 18px;
  }
  .try {
    max-width: none;
  }
  .guide-inner {
    max-width: 640px;
  }
  .guide-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  details {
    scroll-margin-top: var(--guide-offset, 100px);
  }
}
@media (max-width: 420px) {
  .site-guide {
    padding: 32px 16px;
  }
}
</style>
