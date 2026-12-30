<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { lang } from '@/language'
import { wording as w } from '@/composables/businessEvidence'
import { localDay } from '@/api/monitor'
import { readSite } from '../monitor/shopSite'
import type { SiteDocument } from './site'
import {
  comparable,
  confirmed,
  conflicts,
  emptyField,
  modeLabels,
  observationDays,
  publicNotices,
  queueLabels,
  sameDoor,
  visibilityLabels,
  weatherLabels,
  type Count,
  type Notice,
} from './field'
import { loadExits, metres, exitsUrl, type Exit } from './fieldRoutes'
import FieldRoute from './FieldRoute.vue'

const props = defineProps<{ data: SiteDocument }>()
const f = computed(() => props.data.field ?? emptyField())
function edit() {
  const data = props.data
  data.field ??= emptyField()
  return data.field
}
const door = computed(() => confirmed(props.data.location))
const today = localDay(Date.now())
const visits = computed(() => observationDays(props.data))
const dates = (n: Notice) => conflicts(n, f.value, visits.value)
const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Sofia',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function addCount() {
  if (!door.value || f.value.counts.length >= 20) return
  edit().counts.unshift({
    ...door.value,
    date: localDay(Date.now()),
    time: clock.format(Date.now()),
    minutes: 15,
    passers: NaN,
    weather: 'unknown',
    direction: 'both',
    visibility: 'unknown',
    queue: 'unknown',
    event: '',
    note: '',
  })
}
function setPassers(c: Count, event: Event) {
  c.passers = (event.target as HTMLInputElement).valueAsNumber
}
function tick(c: Count, n: number) {
  c.passers = Math.max(0, Math.min(99999, (Number(c.passers) || 0) + n))
}
function end(c: Count) {
  if (!c.time || !c.minutes) return '—'
  const [h, m] = c.time.split(':').map(Number)
  const n = h! * 60 + m! + c.minutes
  return (
    String(Math.floor(n / 60) % 24).padStart(2, '0') +
    ':' +
    String(n % 60).padStart(2, '0') +
    (n >= 1440 ? ' (+1)' : '')
  )
}

const exits = shallowRef<Exit[]>()
const loading = ref(false)
const failed = ref(false)
const expanded = ref(false)
const origin = ref('')
const lat = ref(''),
  lng = ref('')
const options = computed(() => {
  const p = door.value
  return p
    ? (exits.value ?? [])
        .map((e) => ({ e, d: metres(e, p) }))
        .filter(({ d }) => d <= 2000)
        .sort((a, b) => a.d - b.d)
        .slice(0, 12)
    : []
})
function exitName(e: Exit) {
  return [w('Metro', 'Метро'), (lang.value === 'en' ? e.en : '') || e.name || '#' + e.id, e.ref && '№' + e.ref]
    .filter(Boolean)
    .join(' · ')
}
async function requestExits() {
  if (exits.value || loading.value) return
  failed.value = false
  loading.value = true
  try {
    exits.value = await loadExits()
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}
function toggleRoutes(event: Event) {
  expanded.value = (event.target as HTMLDetailsElement).open
  if (expanded.value) void requestExits()
}
function chooseExit(event: Event) {
  const box = event.target as HTMLSelectElement
  const exit = options.value.find((o) => o.e.id === Number(box.value))?.e
  if (exit) {
    origin.value = exitName(exit).slice(0, 120)
    lat.value = String(exit.lat)
    lng.value = String(exit.lng)
  }
  box.selectedIndex = 0
}
const from = computed(() => readSite(lat.value, lng.value))
function addRoute() {
  if (!door.value || !from.value || !origin.value.trim() || f.value.approaches.length >= 5) return
  edit().approaches.unshift({
    ...door.value,
    fromLat: from.value.lat,
    fromLng: from.value.lng,
    name: origin.value.trim(),
    walked: '',
    note: '',
  })
  origin.value = ''
  lat.value = ''
  lng.value = ''
}
function setDate(k: 'fitout' | 'opening', event: Event) {
  edit()[k] = (event.target as HTMLInputElement).value
}
function addNotice() {
  if (f.value.notices.length >= 10) return
  edit().notices.unshift({ name: '', mode: 'walk', from: '', to: '', source: '', checked: '' })
}
</script>
<template>
  <div class="field-editor">
    <details>
      <summary>{{ w('Storefront counts', 'Броене пред обекта') }} · {{ f.counts.length }}</summary>
      <p>
        {{
          w(
            'Count passersby on the storefront side only. Repeat at each door on the same weekday, at the same time and for the same duration.',
            'Бройте минувачите само от страната на витрината. Повторете пред всеки вход в същия ден от седмицата, по същото време и за същия период.',
          )
        }}
      </p>
      <p v-if="!door" class="flag">
        {{
          w(
            'Confirm the entrance, reviewer, date and source under Location and evidence.',
            'Потвърдете входа, проверяващия, датата и източника в местоположението.',
          )
        }}
      </p>
      <button v-else-if="f.counts.length < 20" type="button" @click="addCount">
        + {{ w('Add timed count', 'Ново броене') }}
      </button>
      <article v-for="(c, i) in f.counts" :key="i">
        <b v-if="!sameDoor(c, door)" class="flag">{{
          w('Other or unconfirmed entrance · excluded', 'Друг или непотвърден вход · извън сравнението')
        }}</b>
        <div class="cells">
          <label
            >{{ w('Visit date', 'Дата на оглед') }}<input type="date" v-model="c.date" :max="today" required
          /></label>
          <label
            >{{ w('Start · Sofia time', 'Начало · софийско време') }}<input type="time" v-model="c.time" required
          /></label>
          <label
            >{{ w('Minutes', 'Минути') }} · {{ w('until', 'до') }} {{ end(c)
            }}<input type="number" inputmode="numeric" min="1" max="180" required v-model.number="c.minutes"
          /></label>
          <label
            >{{ w('Direction', 'Посока')
            }}<select v-model="c.direction">
              <option value="both">{{ w('Both directions', 'И двете') }}</option>
              <option value="one">{{ w('One direction', 'Една посока') }}</option>
            </select></label
          >
        </div>
        <label
          >{{ w('Passersby · same side', 'Минувачи · от същата страна') }}
          <input
            type="number"
            min="0"
            max="99999"
            inputmode="numeric"
            :value="Number.isFinite(c.passers) ? c.passers : ''"
            @input="setPassers(c, $event)"
            required
            :placeholder="w('Enter 0 for none', 'Въведете 0 при липса')"
          />
        </label>
        <div class="tally">
          <button type="button" :disabled="!c.passers" @click="tick(c, -1)">−1</button>
          <button type="button" class="primary" :disabled="c.passers >= 99999" @click="tick(c, 1)">
            +1 {{ w('passerby', 'минувач') }} · {{ Number.isFinite(c.passers) ? c.passers : '—' }}
          </button>
        </div>
        <div class="cells">
          <label
            >{{ w('Weather', 'Време')
            }}<select v-model="c.weather">
              <option v-for="(label, key) in weatherLabels" :key="key" :value="key">{{ w(label[0], label[1]) }}</option>
            </select></label
          >
          <label
            >{{ w('Shopfront', 'Витрина')
            }}<select v-model="c.visibility">
              <option v-for="(label, key) in visibilityLabels" :key="key" :value="key">
                {{ w(label[0], label[1]) }}
              </option>
            </select></label
          >
          <label
            >{{ w('Queue space', 'Място за опашка')
            }}<select v-model="c.queue">
              <option v-for="(label, key) in queueLabels" :key="key" :value="key">{{ w(label[0], label[1]) }}</option>
            </select></label
          >
          <label
            >{{ w('Event or disruption', 'Събитие или пречка')
            }}<input v-model.trim="c.event" maxlength="120" :placeholder="w('Leave blank if none', 'Празно, ако няма')"
          /></label>
        </div>
        <label
          >{{ w('Crossings, direction and observations', 'Пресичания, посока и наблюдения')
          }}<input v-model="c.note" maxlength="300"
        /></label>
        <p v-if="c.date && !comparable(c, f.notices)" class="flag">
          {{
            w(
              'Repeat in both directions with known weather, outside events and notice dates.',
              'Повторете за двете посоки при известно време, извън събития и дати на ограничения.',
            )
          }}
        </p>
        <button type="button" @click="f.counts.splice(i, 1)">{{ w('Remove count', 'Изтрий броенето') }}</button>
      </article>
    </details>

    <details @toggle="toggleRoutes">
      <summary>{{ w('Routes to the entrance', 'Подходи към входа') }} · {{ f.approaches.length }}</summary>
      <p v-if="!door" class="flag">
        {{
          w(
            'Confirm the site entrance first, including source, reviewer and date.',
            'Първо потвърдете входа, източника, проверяващия и датата.',
          )
        }}
      </p>
      <template v-else-if="f.approaches.length < 5">
        <p>
          {{
            w(
              'Choose a metro exit or enter a start such as a car park or housing block. Preview a walking route to this door.',
              'Изберете изход на метрото или въведете начало като паркинг или жилищен блок. Вижте примерен пешеходен маршрут до входа.',
            )
          }}
        </p>
        <div v-if="failed" role="alert">
          {{ w('Metro exits unavailable.', 'Изходите на метрото са недостъпни.') }}
          <button type="button" @click="requestExits">{{ w('Retry', 'Нов опит') }}</button>
        </div>
        <label v-else
          >{{ w('Metro exits · straight line', 'Изходи на метрото · по права линия') }}
          <select @change="chooseExit" :disabled="!options.length">
            <option value="">
              {{
                loading
                  ? w('Loading…', 'Зареждане…')
                  : options.length
                    ? w('Choose nearby exit', 'Изберете близък изход')
                    : w('No mapped exit within 2 km', 'Няма нанесен изход до 2 км')
              }}
            </option>
            <option v-for="{ e, d } in options" :key="e.id" :value="e.id">
              {{ Math.round(d) }} {{ w('m', 'м') }} · {{ exitName(e) }}
            </option>
          </select>
        </label>
        <small
          ><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer"
            >© OpenStreetMap · ODbL</a
          >
          · <a :href="exitsUrl" download>{{ w('Exits', 'Изходи') }} · 26.12.2026 ↓</a></small
        >
        <label
          >{{ w('Starting point name', 'Име на началната точка') }}<input v-model="origin" maxlength="120"
        /></label>
        <div class="cells">
          <label
            >{{ w('Start latitude', 'Начална ширина') }}<input v-model="lat" inputmode="decimal" placeholder="42.69"
          /></label>
          <label
            >{{ w('Start longitude', 'Начална дължина') }}<input v-model="lng" inputmode="decimal" placeholder="23.32"
          /></label>
        </div>
        <p v-if="(lat || lng) && !from" class="flag">
          {{ w('Use both coordinates in Sofia.', 'Въведете двете координати в София.') }}
        </p>
        <button type="button" @click="addRoute" :disabled="!from || !origin.trim()">
          + {{ w('Add approach', 'Добави подход') }}
        </button>
      </template>
      <article v-for="(a, i) in f.approaches" :key="i">
        <b>{{ a.name }}</b> · {{ a.fromLat.toFixed(5) }}, {{ a.fromLng.toFixed(5) }}
        <FieldRoute v-if="expanded && sameDoor(a, door)" :approach="a" />
        <p class="flag" v-else-if="!sameDoor(a, door)">
          {{
            w(
              'Earlier or unconfirmed entrance. Add a new approach after confirmation.',
              'Предишен или непотвърден вход. Добавете нов подход след проверка.',
            )
          }}
        </p>
        <label
          >{{ w('Walked in person on', 'Проверено пеша на') }}<input v-model="a.walked" type="date" :max="today"
        /></label>
        <label
          >{{ w('Crossings, stairs, barriers and detours', 'Пресичания, стълби, прегради и обходи')
          }}<textarea v-model="a.note" rows="2" maxlength="300" />
        </label>
        <button type="button" @click="f.approaches.splice(i, 1)">{{ w('Remove approach', 'Премахни подхода') }}</button>
      </article>
    </details>

    <details>
      <summary>
        {{ w('Access during fit-out and opening', 'Достъп при ремонт и откриване') }} · {{ f.notices.length }}
      </summary>
      <div class="cells">
        <label
          >{{ w('Fit-out starts', 'Начало на ремонта')
          }}<input type="date" :value="f.fitout" :max="f.opening" @input="setDate('fitout', $event)"
        /></label>
        <label
          >{{ w('Opening day', 'Откриване')
          }}<input type="date" :value="f.opening" :min="f.fitout" @input="setDate('opening', $event)"
        /></label>
      </div>
      <p>
        {{
          w(
            'Check official changes and add notices affecting this site or approach. Only your entries trigger alerts. Opening week includes the opening day and the next six days.',
            'Проверете официалните промени и добавете засягащите обекта или подхода. Сигналите използват само вашите записи. Седмицата включва откриването и следващите шест дни.',
          )
        }}
      </p>
      <div class="bar">
        <a v-for="link in publicNotices" :key="link.url" :href="link.url" target="_blank" rel="noopener noreferrer"
          >{{ w(link.label[0], link.label[1]) }} ↗</a
        >
      </div>
      <button v-if="f.notices.length < 10" type="button" @click="addNotice">
        + {{ w('Add access notice', 'Добави ограничение') }}
      </button>
      <article v-for="(n, i) in f.notices" :key="i">
        <label
          >{{ w('Affected approach and change', 'Засегнат подход и промяна')
          }}<input v-model.trim="n.name" maxlength="120" required
        /></label>
        <div class="cells">
          <label
            >{{ w('Applies to', 'Засяга')
            }}<select v-model="n.mode">
              <option v-for="(label, key) in modeLabels" :key="key" :value="key">{{ w(label[0], label[1]) }}</option>
            </select></label
          >
          <label>{{ w('Confirmed on', 'Потвърдено на') }}<input v-model="n.checked" type="date" :max="today" /></label>
          <label>{{ w('From', 'От') }}<input type="date" v-model="n.from" :max="n.to" required /></label>
          <label>{{ w('Through', 'До включително') }}<input type="date" v-model="n.to" :min="n.from" required /></label>
        </div>
        <label>{{ w('Source or link', 'Източник или връзка') }}<input v-model.trim="n.source" maxlength="300" /></label>
        <p v-if="n.from && n.to && dates(n).active" role="status" class="flag">
          {{ w('Check access', 'Проверете достъпа') }} ·
          {{
            [
              dates(n).fitout && w('Fit-out', 'Ремонт'),
              dates(n).opening && w('Opening week', 'Седмица на откриване'),
              ...dates(n).visits,
            ]
              .filter(Boolean)
              .join(' · ')
          }}
        </p>
        <button type="button" @click="f.notices.splice(i, 1)">
          {{ w('Remove notice', 'Премахни ограничението') }}
        </button>
      </article>
    </details>
  </div>
</template>
<style scoped>
.field-editor {
  border-top: 1px solid #49433f;
  overflow-wrap: anywhere;
}
details {
  padding: 14px 0;
}
details + details {
  border-top: 1px solid #49433f;
}
summary {
  cursor: pointer;
  font-weight: 600;
}
.cells {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 12px;
}
article {
  border-radius: 10px;
  margin: 12px 0;
  padding: 12px;
  background: #ffffff08;
  border: 1px solid #ffffff1a;
}
.flag {
  color: #ffd096 !important;
}
.tally {
  display: grid;
  grid-template-columns: 1fr 3fr;
  gap: 8px;
}
.tally button {
  min-height: 48px;
  touch-action: manipulation;
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
label {
  min-width: 0;
}
.bar {
  margin: 10px 0;
}
@media (max-width: 510px) {
  .cells {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
