<script setup lang="ts">
import { computed, ref } from 'vue'
import { tr } from '@/language'
import TimeOnMarket from '@/components/TimeOnMarket.vue'
import { areaLabel, category, portalName, rentLabel, sofiaDate, type AddressOffer } from '@/api/adresLocations'
import {
  changeLabel,
  eventType,
  key,
  labels,
  searchDistricts,
  snapshotPrice,
  type Event,
  type Filters,
} from '@/api/monitor'
import { propertyLabels, typeLabel } from './offerEvidence'
import { useBriefReview } from './searchBrief'
import type { SavedSearch } from './useReview'

const props = defineProps<{ brief: SavedSearch; sale: boolean }>()
type BriefText = Required<Pick<SavedSearch, 'name' | 'format' | 'requirements'>>
const emit = defineEmits<{
  apply: [filters: Filters]
  open: [offer: AddressOffer, event?: Event]
  review: [through: number]
  remove: []
  edit: [text: BriefText]
}>()
const open = ref(false)
const listings = ref(false)
const removing = ref(false)
const draft = ref<BriefText>()
function edit() {
  const { name, format = '', requirements = '' } = props.brief
  draft.value = { name, format, requirements }
}
function saveText() {
  if (!draft.value?.name.trim()) return
  emit('edit', draft.value)
  draft.value = undefined
}
const districts = computed(() => searchDistricts(props.brief))
const filters = computed(() => {
  const values = propertyLabels(props.brief.filters)
    .filter((chip) => chip.key !== 'district')
    .map((chip) => chip.label)
  if (props.brief.filters.polygon?.length) values.push(tr('Drawn area'))
  return values.join(' · ')
})
const {
  summary,
  rows,
  afterEvent,
  inventory,
  afterOffer,
  total,
  active,
  from,
  through,
  busy,
  failed,
  canReview,
  load,
  reset,
} = useBriefReview(props.brief, props.sale)

function refresh() {
  open.value = true
  listings.value = false
  void load('summary')
}
function close() {
  open.value = false
  reset()
}
function apply(district: string) {
  const f = props.brief.filters
  emit('apply', {
    ...f,
    polygon: f.polygon?.slice() ?? [],
    district,
    type: f.type ? category({ property_type: f.type }) : '',
  })
}
function showListings() {
  listings.value = true
  if (!inventory.value.length && active.value !== 0) void load('inventory')
}
function review() {
  if (!canReview.value) return
  emit('review', through.value)
  close()
}
const date = (time: number) => sofiaDate(new Date(time).toISOString())
function listing(o: AddressOffer) {
  return [o.neighborhood || tr('Sofia'), typeLabel(category(o)), areaLabel(o), portalName(o.source) + ' #' + o.offer_id]
    .filter(Boolean)
    .join(' · ')
}
</script>

<template>
  <article class="brief">
    <div class="bar">
      <h3>
        {{ brief.name }}<span v-if="brief.format"> · {{ brief.format }}</span>
      </h3>
      <button class="primary" :aria-expanded="open" @click="open ? close() : refresh()">
        {{ open ? tr('Close') : tr('Review changes') }}
      </button>
      <template v-if="!removing && !draft">
        <button @click="edit">{{ tr('Edit brief') }}</button>
        <button :aria-label="tr('Remove ') + brief.name" @click="removing = true">{{ tr('Remove') }}</button>
      </template>
      <template v-if="removing">
        <button @click="emit('remove')">{{ tr('Remove search') }}</button>
        <button @click="removing = false">{{ tr('Cancel') }}</button>
      </template>
    </div>
    <div class="bar">
      <small>{{ tr('Listings') }} →</small>
      <button v-for="district in districts.length ? districts : ['']" :key="district" @click="apply(district)">
        {{ district || tr('All neighborhoods') }}
      </button>
      <small>{{ filters }}</small>
    </div>
    <form v-if="draft" class="edit-brief" @submit.prevent="saveText">
      <label>{{ tr('Search name') }}<input v-model.trim="draft.name" required maxlength="80" /></label>
      <label>{{ tr('Business format') }}<input v-model.trim="draft.format" maxlength="80" /></label>
      <label
        >{{ tr('Hard requirements') }}<textarea v-model.trim="draft.requirements" rows="2" maxlength="600"></textarea>
      </label>
      <div class="bar">
        <button :disabled="!draft.name.trim()" class="primary">{{ tr('Save brief') }}</button>
        <button type="button" @click="draft = undefined">{{ tr('Cancel') }}</button>
      </div>
    </form>
    <div v-else-if="brief.requirements" class="notes">
      <b>{{ tr('Hard requirements') }}</b> · {{ brief.requirements }}
    </div>
    <small v-if="brief.reviewedThrough" role="status"
      >{{ tr('Reviewed through') }} {{ date(brief.reviewedThrough) }}</small
    >
    <div v-if="open" class="review">
      <div class="bar">
        <b>{{ tr('Changes') }} · {{ date(from) }} → {{ date(through) }} · {{ tr('Sofia') }}</b>
        <button :disabled="busy" @click="refresh">{{ tr('Refresh') }}</button>
      </div>
      <small>{{
        tr(
          'Uses this saved search across all selected neighborhoods. Changes come from scans completed in this period and match the latest listing details.',
        )
      }}</small>
      <div v-if="failed" role="alert">
        {{ tr('The results changed or could not be loaded. Refresh to retry. Your review date is unchanged.') }}
      </div>
      <template v-else-if="summary">
        <div class="bar">
          <button :aria-pressed="!listings" :disabled="busy" @click="listings = false">
            {{ tr('Changes') }} · {{ total ?? '—' }}
          </button>
          <button :aria-pressed="listings" :disabled="busy" @click="showListings">
            {{ tr('Active listings') }} · {{ active ?? '—' }}
          </button>
        </div>
        <template v-if="!listings">
          <small v-if="!summary.covered">{{
            tr('No completed scans for this period and portal selection. Change counts have no coverage.')
          }}</small>
          <small v-else-if="summary.baseline_only">{{ tr('Initial scan only') }}</small>
          <small v-else-if="total === 0">{{ tr('No changes matched this search.') }}</small>
          <div v-if="total" class="bar counts">
            <template v-for="(label, kind) in labels" :key="kind">
              <span v-if="summary.counts?.[kind]" :data-kind="kind">{{ tr(label) }} · {{ summary.counts[kind] }}</span>
            </template>
          </div>
          <button v-for="{ event, offer } in rows" :key="event.id" class="result" @click="emit('open', offer, event)">
            <b :data-kind="eventType(event)">{{ tr(labels[eventType(event)]) }} · {{ sofiaDate(event.at) }}</b>
            <span>{{ listing(offer) }}<TimeOnMarket :offer="offer" /></span>
            <b v-if="event.kind === 'price_changed'"
              >{{ snapshotPrice(event.before, sale) }} → {{ snapshotPrice(event.after, sale) }}
              {{ changeLabel(event) }}</b
            >
            <b v-else>{{ snapshotPrice(event.after ?? event.before, sale) }}</b>
          </button>
          <button v-if="afterEvent" :disabled="busy" @click="load('activity')">
            {{ tr('Show more') }} · {{ rows.length }} / {{ total }}
          </button>
          <button v-if="canReview" class="primary" @click="review">{{ tr('Mark this period reviewed') }}</button>
        </template>
        <template v-else>
          <small v-if="active === 0">{{ tr('No active listings match these filters.') }}</small>
          <button v-for="o in inventory" :key="key(o)" class="result" @click="emit('open', o)">
            <span>{{ listing(o) }}<TimeOnMarket :offer="o" /></span>
            <b>{{ rentLabel(o, sale) }}</b>
          </button>
          <button v-if="afterOffer" :disabled="busy" @click="load('inventory')">
            {{ tr('Show more') }} · {{ inventory.length }} / {{ active }}
          </button>
        </template>
      </template>
      <small v-if="busy" role="status">{{ tr('Loading…') }}</small>
    </div>
  </article>
</template>

<style scoped>
.brief,
.review {
  display: grid;
  gap: 10px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.brief {
  border-top: 1px solid var(--line);
  padding: 14px 0;
  font-size: 13px;
}
.review {
  background: #ffffff04;
  padding: 12px;
  border-radius: 10px;
}
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.bar h3 {
  margin: 0 auto 0 0;
  font-size: 16px;
}
.bar h3 span {
  color: var(--accent);
}
.bar button[aria-pressed='true'] {
  border-color: var(--accent);
  color: var(--accent);
}
.notes {
  white-space: pre-wrap;
  line-height: 1.5;
}
.edit-brief {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(224px, 100%), 1fr));
  gap: 12px;
}
.edit-brief label {
  display: grid;
  align-content: start;
  gap: 6px;
  min-width: 0;
}
.edit-brief :is(input, textarea) {
  width: 100%;
  box-sizing: border-box;
  min-width: 0;
}
.edit-brief .bar {
  grid-column: 1 / -1;
}
.brief button.result {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
  align-items: center;
  text-align: left;
}
.result span {
  flex: 1 1 230px;
}
.counts span,
.result [data-kind] {
  color: var(--tone, var(--ink));
}
.counts span {
  background: var(--wash, var(--panel));
  padding: 6px 10px;
  border-radius: 6px;
}
.review > button:not(.result) {
  justify-self: start;
}
@media (max-width: 620px) {
  .bar h3 {
    width: 100%;
  }
  .brief button {
    min-height: 44px;
  }
  .review {
    padding: 6px;
  }
}
</style>
