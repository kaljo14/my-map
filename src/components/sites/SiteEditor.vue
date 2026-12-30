<script setup lang="ts">
import { computed, defineAsyncComponent, onScopeDispose, ref } from 'vue'
import { tr } from '@/language'
import { wording } from '@/composables/businessEvidence'
import { businessSelector } from '@/businessSelector'
import { residentialTitle } from '@/composables/retailScope'
import { areaLabel, rentLabel, sofiaDate } from '@/api/adresLocations'
import { localDay } from '@/api/monitor'
import type { Location } from '@/composables/buildingPicker'
import type { SavedSearch } from '../monitor/useReview'
import { evidenceOptions, inSofia, readSite } from '../monitor/shopSite'
import PlanBasics from './PlanBasics.vue'
import FieldEditor from './FieldEditor.vue'
import { newPlan, validAmount } from './plan'
import { suggested } from './decision'
import {
  amount,
  clone,
  criteria,
  fit,
  latestSource,
  linkSource,
  placed,
  recurring,
  stages,
  unlinkSource,
  usableBrief,
  type SiteDocument,
  type Evidence,
  type SiteSource,
} from './site'

const ShopPinMap = defineAsyncComponent(() => import('../monitor/ShopPinMap.vue'))
const props = defineProps<{ searches: SavedSearch[] }>()
const data = defineModel<SiteDocument>({ required: true })
data.value.plan ??= newPlan()
const plan = computed({ get: () => data.value.plan!, set: value => { data.value.plan = value } })
function requireSuggested() {
  for (const key of suggested[plan.value.profile]) data.value.checks[key].required = true
}
const lat = ref(String(data.value.location.point?.lat ?? ''))
const lng = ref(String(data.value.location.point?.lng ?? ''))
const point = computed(() => readSite(lat.value, lng.value))
const invalid = computed(() => !!(lat.value || lng.value) && !point.value)
const today = localDay(Date.now())
const mapOpen = ref(false)
const labels = {
  address: 'Street address',
  building: 'Building',
  unit: 'Unit',
  entrance: 'Entrance',
  reviewer: 'Reviewed by',
  source: 'Evidence source',
}
const costs = {
  rent: 'Asking rent per month',
  extras: 'Known extras per month',
  estimate: 'Other monthly estimate',
  upfront: 'Upfront costs',
}
const results = {
  blocked: 'Required check failed',
  pending: 'Required checks pending',
  passed: 'Required checks passed',
  unset: 'No required checks',
}
const briefs = computed(() => props.searches.filter(usableBrief))
const residential = computed(() => businessSelector && (residentialTitle(data.value.name) || residentialTitle(data.value.format)))
const total = computed(() => recurring(data.value.costs))
const formatPoint = (p: Location) => p.lat.toFixed(6) + ', ' + p.lng.toFixed(6)
function showPoint(p?: Location) {
  lat.value = String(p?.lat ?? '')
  lng.value = String(p?.lng ?? '')
}
function update() {
  data.value.location = placed(data.value.location, point.value)
}
function choose(p?: Location) {
  showPoint(p)
  update()
}
function restore(previous: Evidence) {
  data.value.location = clone(previous)
  showPoint(previous.point)
}
function finishTask() {
  data.value.due = ''
  data.value.nextAction = ''
}
function importBrief(e: Event) {
  const box = e.target as HTMLSelectElement
  const brief = briefs.value[box.selectedIndex - 1]
  if (!brief) return
  data.value.format = brief.format ?? ''
  data.value.requirements = brief.requirements ?? ''
  box.selectedIndex = 0
}
function snapshot(s: SiteSource) {
  const a = s.asking
  return [
    s.label,
    tr(s.kind === 'manual' ? 'Manual listing' : s.kind === 'rent' ? 'Rent' : 'Sale'),
    s.observedAt && sofiaDate(s.observedAt),
    s.status && tr(s.status),
    a && rentLabel(a, s.kind === 'sale'),
    a && areaLabel(a),
    a && tr('VAT') + ' ' + tr(a.vat),
    s.original && tr('Original pin') + ' ' + formatPoint(s.original),
  ]
    .filter(Boolean)
    .join(' · ')
}
const checking = ref(false)
const message = ref('')
const controller = new AbortController()
onScopeDispose(() => controller.abort())
async function refreshListing(source: SiteSource) {
  checking.value = true
  message.value = ''
  try {
    const current = await latestSource(source, AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]))
    if (controller.signal.aborted) return
    const before = data.value.history.length
    linkSource(data.value, current)
    message.value =
      before === data.value.history.length
        ? 'No newer observation.'
        : 'Listing updated in this draft. Saved costs stay unchanged.'
  } catch {
    message.value = 'Listing unavailable. The saved observation has been kept.'
  } finally {
    checking.value = false
  }
}
defineExpose({ invalid, checking, residential })
</script>
<template>
  <div class="cells">
    <label>{{ tr('Site name') }}<input v-model.trim="data.name" autofocus required maxlength="120" /></label>
    <label
      >{{ tr('Stage')
      }}<select :aria-label="tr('Stage')" v-model="data.stage">
        <option v-for="(label, value) in stages" :key="value" :value="value">{{ tr(label) }}</option>
      </select></label
    >
    <label>{{ tr('District') }}<input v-model.trim="data.district" maxlength="160" /></label>
    <label>{{ tr('Business format') }}<input v-model.trim="data.format" maxlength="160" /></label>
  </div>
  <p v-if="residential" role="alert">{{ wording('Enter a commercial site name and format.', 'Въведете име и формат на бизнес обект.') }}</p>
  <label v-if="briefs.length"
    >{{ tr('Replace format and requirements from a saved search') }}
    <select @change="importBrief">
      <option>{{ tr('Select a brief') }}</option>
      <option v-for="(s, i) in briefs" :key="i">{{ s.name }}</option>
    </select>
  </label>
  <label>{{ tr('Requirements') }}<textarea v-model="data.requirements" rows="2" maxlength="3000" /></label>
  <PlanBasics v-model="plan" />
  <div class="cells">
    <label>{{ wording('Usable floor area (m²)','Полезна площ (м²)') }}
      <input v-model.trim="data.usableArea" inputmode="decimal" maxlength="12"
        :aria-invalid="!validAmount(data.usableArea ?? '',true)" />
    </label>
    <label class="branch"><input type="checkbox" v-model="data.branch" />
      {{ wording('Existing branch in my network','Мой действащ обект') }}</label>
  </div>
  <p v-if="!validAmount(data.usableArea ?? '',true)" role="alert">{{ wording('Enter a positive area or leave it blank.','Въведете положителна площ или оставете празно.') }}</p>
  <section v-if="data.sources.length || data.history.length">
    <h3>{{ tr('Linked listings') }} · {{ data.sources.length }}</h3>
    <p>{{ tr('Snapshots when linked. Open each listing for changes. Only link ads for the same unit.') }}</p>
    <p v-if="message" role="status">{{ tr(message) }}</p>
    <article v-for="(s, i) in data.sources" :key="s.kind + s.key">
      <p>{{ snapshot(s) }}</p>
      <div class="bar">
        <RouterLink
          v-if="s.kind !== 'manual'"
          :to="{
            path: '/business/listings',
            query: { offer: s.key, market: s.kind },
          }"
          target="_blank"
          rel="noopener"
          >{{ tr('View listing') }} ↗</RouterLink
        >
        <button type="button" :disabled="checking" @click="refreshListing(s)">
          {{ tr(checking ? 'Checking…' : 'Check listing') }}
        </button>
        <button v-if="s.original && inSofia(s.original)" type="button" @click="choose(s.original)">
          {{ tr('Use as possible location') }}
        </button>
        <button type="button" :disabled="checking" @click="unlinkSource(data, i)">{{ tr('Unlink') }}</button>
      </div>
    </article>
    <details v-if="data.history.length">
      <summary>{{ tr('Previous snapshots') }} · {{ data.history.length }}</summary>
      <p v-for="(s, i) in data.history" :key="i">{{ snapshot(s) }}</p>
    </details>
  </section>
  <details class="location">
    <summary>
      {{ tr('Location and evidence') }} ·
      {{ point ? tr(evidenceOptions.find((e) => e.value === data.location.evidence)!.label) : tr('No pin') }}
    </summary>
    <p>{{ tr('Leave the pin empty for district-only leads. Moving it resets verification.') }}</p>
    <div class="bar">
      <button type="button" @click="mapOpen = !mapOpen">{{ tr(mapOpen ? 'Hide map' : 'Pick on map') }}</button>
      <button type="button" v-if="lat || lng" @click="choose()">{{ tr('Remove pin') }}</button>
    </div>
    <ShopPinMap v-if="mapOpen" :point="point" :district="data.district" :checked="false" :nearby="[]" @place="choose" />
    <div class="cells">
      <label>{{ tr('Latitude') }}<input v-model="lat" @input="update" inputmode="decimal" placeholder="42.69" /></label>
      <label
        >{{ tr('Longitude') }}<input v-model="lng" @input="update" inputmode="decimal" placeholder="23.32"
      /></label>
    </div>
    <p v-if="invalid" role="alert">{{ tr('Enter both coordinates in Sofia or remove the pin.') }}</p>
    <div class="cells">
      <label
        >{{ tr('Verification')
        }}<select :aria-label="tr('Verification')" v-model="data.location.evidence">
          <option
            v-for="e in evidenceOptions"
            :key="e.value"
            :value="e.value"
            :disabled="!point && e.value !== 'candidate'"
          >
            {{ tr(e.label) }}
          </option>
        </select></label
      >
      <label
        >{{ tr('Evidence date')
        }}<input
          type="date"
          v-model="data.location.date"
          :max="today"
          :required="data.location.evidence !== 'candidate'"
      /></label>
      <label v-for="(label, field) in labels" :key="field"
        >{{ tr(label) }}
        <input
          v-model.trim="data.location[field]"
          maxlength="300"
          :required="['source', 'reviewer'].includes(field) && data.location.evidence !== 'candidate'"
        />
      </label>
    </div>
    <details v-if="data.corrections.length">
      <summary>{{ tr('Earlier locations') }} · {{ data.corrections.length }}</summary>
      <article v-for="(correction, i) in data.corrections" :key="i">
        <p>
          {{
            [
              sofiaDate(correction.changedAt),
              correction.prior.point && formatPoint(correction.prior.point),
              correction.prior.address,
              correction.prior.building,
              correction.prior.unit,
              correction.prior.entrance,
              correction.prior.reviewer,
              correction.prior.source,
            ]
              .filter(Boolean)
              .join(' · ')
          }}
        </p>
        <button type="button" @click="restore(correction.prior)">{{ tr('Restore location') }}</button>
      </article>
    </details>
  </details>
  <details>
    <summary>{{ tr('Format fit') }} · {{ tr(results[fit(data.checks)]) }}</summary>
    <p>{{ tr('Unchecked requirements are preferences. Unknowns stay open.') }}</p>
    <p>{{ wording('Suggested for this business','Предложения за този бизнес') }} · {{ suggested[plan.profile].map(tr).join(', ') }}</p>
    <button type="button" @click="requireSuggested">{{ wording('Add suggested requirements','Добави предложените изисквания') }}</button>
    <div v-for="c in criteria" :key="c" class="check">
      <span>{{ tr(c) }}</span>
      <label
        ><input v-model="data.checks[c].required" type="checkbox" :aria-label="tr(c) + ' · ' + tr('Required')" />
        {{ tr('Required') }}</label
      >
      <select v-model="data.checks[c].status" :aria-label="tr(c)">
        <option value="unknown">{{ tr('Unknown') }}</option>
        <option value="pass">{{ tr('Pass') }}</option>
        <option value="fail">{{ tr('Fail') }}</option>
      </select>
    </div>
  </details>
  <details>
    <summary>
      {{ tr('Costs') }} · {{ total == null ? tr('Monthly total incomplete') : '€' + total + tr('/mo') }}
    </summary>
    <p>
      {{
        tr(
          'Use the same VAT basis for rent and extras. Enter zero for no extras. Estimates and upfront costs are separate.',
        )
      }}
    </p>
    <div class="cells">
      <label v-for="(label, k) in costs" :key="k"
        >{{ tr(label) }} (€)
        <input
          v-model.trim="data.costs[k]"
          inputmode="decimal"
          maxlength="12"
          :aria-invalid="!!data.costs[k] && amount(data.costs[k]) === null"
        />
      </label>
      <label
        >{{ tr('VAT')
        }}<select :aria-label="tr('VAT')" v-model="data.costs.vat">
          <option v-for="v in ['included', 'excluded', 'unknown']" :key="v" :value="v">{{ tr(v) }}</option>
        </select></label
      >
    </div>
  </details>
  <FieldEditor :data="data" />
  <details>
    <summary>{{ tr('Visits and notes') }} · {{ data.visits.length }}</summary>
    <label>{{ tr('Private notes') }}<textarea v-model="data.notes" rows="3" maxlength="6000" /></label>
    <article v-for="(visit, i) in data.visits" :key="i">
      <label>{{ tr('Visit date') }}<input type="date" required v-model="visit.date" :max="today" /></label>
      <label>{{ tr('Observation') }}<textarea v-model="visit.note" rows="2" maxlength="2000" required /></label>
      <button type="button" @click="data.visits.splice(i, 1)">{{ tr('Remove visit') }}</button>
    </article>
    <button type="button" @click="data.visits.push({ date: today, note: '' })">{{ tr('Add visit') }}</button>
  </details>
  <div class="cells">
    <label
      >{{ tr('Next action') }}<input v-model.trim="data.nextAction" maxlength="300" :required="!!data.due"
    /></label>
    <label>{{ tr('Due date in Sofia') }}<input type="date" v-model="data.due" /></label>
  </div>
  <button
    type="button"
    v-if="data.due || data.nextAction"
    @click="finishTask"
  >
    {{ tr('Mark done') }}
  </button>
  <label>{{ tr('Decision and reasons') }}<textarea v-model="data.decision" rows="2" maxlength="2000" /></label>
  <details v-if="data.decisions?.length">
    <summary>{{ tr('Decision history') }} · {{ data.decisions.length }}</summary>
    <p v-for="(entry, i) in data.decisions" :key="i">
      {{ [sofiaDate(entry.changedAt), tr(stages[entry.stage]), entry.reason].filter(Boolean).join(' · ') }}
    </p>
  </details>
</template>
<style scoped>
.cells,
.check {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 14px;
}
.check {
  grid-template-columns: 1.5fr 1.3fr 1fr;
  align-items: center;
  gap: 6px;
  padding: 5px 0;
}
.check label, .cells .branch {
  display: flex;
  align-items: center;
  margin: 0;
  gap: 4px;
}
article {
  background: #ffffff08;
  border-radius: 9px;
  padding: 10px 12px;
  margin: 8px 0;
}
section,
details {
  border-top: 1px solid #49433f;
  padding: 14px 0;
}
summary {
  cursor: pointer;
  font-weight: 600;
}
:deep(button.center) {
  position: absolute;
  top: 8px;
  left: 8px;
}
@media (max-width: 510px) {
  .cells {
    grid-template-columns: minmax(0, 1fr);
  }
  .check {
    grid-template-columns: 1fr 1fr;
  }
  .check span {
    grid-column: 1 / -1;
  }
}
</style>
