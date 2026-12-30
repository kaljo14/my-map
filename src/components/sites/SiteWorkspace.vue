<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onScopeDispose,
  ref,
  shallowRef,
  watch,
} from 'vue'
import { tr } from '@/language'
import { wording } from '@/composables/businessEvidence'
import { isLoaded, isAuthenticated, userProfile } from '@/services/auth'
import { localDay } from '@/api/monitor'
import type { SavedSearch } from '../monitor/useReview'
import { evidenceOptions, siteMap } from '../monitor/shopSite'
import {
  fetchSites,
  IdentityError,
  localMode,
  saveSite,
  SiteError,
} from './siteStore'
import {
  clone,
  freshSite,
  linkSource,
  revision,
  recurring,
  sameSource,
  stages,
  visibleSeed,
  type Seed,
  type SiteRow,
} from './site'
import SiteEditor from './SiteEditor.vue'
import { validAmount, validPlan, type Plan } from './plan'
import { fieldAlertCount, validField } from './field'
import { exampleSites } from './exampleSites'
const SiteDecision = defineAsyncComponent(() => import('./SiteDecision.vue'))

const props = defineProps<{ visible?: boolean; searches?: SavedSearch[] }>()
const owner = computed(() =>
  localMode
    ? 'local-guest'
    : isLoaded.value && isAuthenticated.value
      ? (userProfile.value?.id ?? '')
      : '',
)
const rows = shallowRef<SiteRow[]>([])
const expanded = ref(false)
const filtered = computed(() =>
  rows.value
    .filter((r) => expanded.value || r.data.stage !== 'archived')
    .sort((a, b) => (a.data.due || 'z').localeCompare(b.data.due || 'z')),
)
const selected = ref<string[]>([])
const chosen = computed(() =>
  selected.value.flatMap((id) => rows.value.filter((r) => r.id === id)),
)
const portfolio = computed(() =>
  rows.value.filter((r) => r.data.stage !== 'archived'),
)
const mapLink = computed(() =>
  chosen.value.every((r) => r.data.location.point)
    ? siteMap(chosen.value.map((r) => r.data.location.point!))
    : undefined,
)
const compare = ref(false)
const examples = shallowRef<SiteRow[]>([])
const dialog = ref<HTMLDialogElement>()
const draft = ref<SiteRow>()
const editor = ref<InstanceType<typeof SiteEditor>>()
const loading = ref(false)
const failed = ref(false)
const saving = ref(false)
const error = ref('')
const saved = ref('')
const target = ref('')
const unreadable = ref(0)
let pending: Seed = {}
let pendingId: string | undefined
let generation = 0

async function load() {
  const request = ++generation
  loading.value = true
  failed.value = false
  try {
    const current = await fetchSites(owner.value)
    if (request === generation) {
      rows.value = current.rows
      unreadable.value = current.unreadable
    }
  } catch (e) {
    if (request === generation) {
      if (e instanceof IdentityError) clearPrivateData()
      failed.value = true
    }
  } finally {
    if (request === generation) loading.value = false
  }
  return request === generation && !failed.value
}
function close() {
  if (saving.value) return
  dialog.value?.close()
  draft.value = undefined
  pending = {}
  pendingId = undefined
  target.value = ''
  error.value = ''
}
function edit(id?: string) {
  const existing = rows.value.find((r) => r.id === id)
  if (id && !existing) {
    failed.value = true
    return
  }
  const next = existing ? clone(existing) : freshSite(pending)
  if (existing && pending.source) linkSource(next.data, pending.source)
  draft.value = next
  void nextTick(() => dialog.value?.querySelector('input')?.focus())
}
async function open(seed: Seed = {}, id?: string) {
  if (!visibleSeed(seed)) return
  close()
  saved.value = ''
  pending = seed
  pendingId = id
  dialog.value?.showModal()
  if (!(await load()) || !dialog.value?.open) return
  const match =
    seed.source &&
    rows.value.find((r) =>
      r.data.sources.some((s) => sameSource(s, seed.source!)),
    )
  if (!seed.source || !rows.value.length || match) edit(match?.id ?? id)
}
async function savePlan(row: SiteRow, plan: Plan) {
  if (saving.value || !validPlan(plan)) return
  const updated = clone(row)
  updated.data.plan = clone(plan)
  await persist(updated)
}
async function submit() {
  if (
    saving.value ||
    !draft.value ||
    editor.value?.checking ||
    editor.value?.residential
  )
    return
  if (editor.value?.invalid) {
    error.value = 'Enter both coordinates in Sofia or remove the pin.'
    return
  }
  const { field, plan, usableArea } = draft.value.data
  if (field && !validField(field)) {
    error.value = wording(
      'Check visit details, approach coordinates and the order of the access dates.',
      'Проверете огледите, координатите на подходите и реда на датите за достъп.',
    )
    return
  }
  if ((plan && !validPlan(plan)) || !validAmount(usableArea ?? '', true)) {
    error.value = wording(
      'Check the budget and usable area. Enter positive amounts or leave them blank.',
      'Проверете бюджета и полезната площ. Въведете положителни числа или оставете празно.',
    )
    return
  }
  const prior = rows.value.find((r) => r.id === draft.value?.id)
  await persist(revision(draft.value, prior))
}
async function persist(row: SiteRow) {
  const request = ++generation
  saving.value = true
  error.value = ''
  try {
    const result = await saveSite(owner.value, row)
    if (request !== generation) return
    rows.value = [result, ...rows.value.filter((r) => r.id !== result.id)]
    if (result.data.stage === 'archived' && !expanded.value)
      selected.value = selected.value.filter((id) => id !== result.id)
    saved.value = result.data.name
    saving.value = false
    close()
  } catch (e) {
    if (request !== generation) return
    if (e instanceof IdentityError) {
      clearPrivateData()
      failed.value = true
      return
    }
    error.value =
      e instanceof SiteError
        ? e.message
        : 'Could not save this site. Check your connection and try again.'
  } finally {
    if (request === generation) saving.value = false
  }
}
function clearPrivateData() {
  ++generation
  unreadable.value = 0
  saving.value = false
  loading.value = false
  saved.value = ''
  selected.value = []
  examples.value = []
  rows.value = []
  compare.value = false
  close()
}
watch(owner, clearPrivateData, { flush: 'sync' })
watch(
  [owner, () => props.visible],
  ([account, visible]) => {
    if (visible && account) void load()
    if (!visible) {
      compare.value = false
      examples.value = []
    }
  },
  { immediate: true },
)
watch([selected, expanded], () => {
  compare.value = false
})
function toggleArchived() {
  expanded.value = !expanded.value
  selected.value = []
}
function closeComparison() {
  compare.value = false
  error.value = ''
}
function refresh() {
  if (
    props.visible &&
    owner.value &&
    !dialog.value?.open &&
    !compare.value &&
    !loading.value
  )
    void load()
}
window.addEventListener('focus', refresh)
onScopeDispose(() => {
  ++generation
  window.removeEventListener('focus', refresh)
})
defineExpose({ open, saved })
</script>
<template>
  <section v-if="visible" class="site-book" id="retail-sites">
    <SiteDecision
      v-if="examples.length"
      :rows="examples"
      :portfolio="examples"
      :saving="false"
      example
      @close="examples = []"
    />
    <template v-else-if="!compare || !chosen.length">
      <div class="bar">
        <h2>{{ tr('Retail sites') }} · {{ filtered.length }}</h2>
        <button class="primary" @click="open()">+ {{ tr('New site') }}</button>
        <button @click="examples = exampleSites()">
          {{ wording('Try a sample comparison', 'Примерно сравнение') }}
        </button>
        <a href="/features#site-selection" target="_blank" rel="noopener noreferrer">
          {{ wording('How site selection works', 'Как работи изборът на обект') }} ↗
        </a>
        <button
          v-if="expanded || filtered.length < rows.length"
          @click="toggleArchived"
        >
          {{ tr(expanded ? 'Hide archived' : 'Show archived') }}
        </button>
      </div>
      <p>
        {{
          tr(
            localMode
              ? 'Local preview. Saved on this browser only.'
              : 'Private to your account. Shared across rental and sale views.',
          )
        }}
        {{
          wording(
            'Compare up to five sites, even without pins.',
            'Сравнете до пет обекта, дори без маркери.',
          )
        }}
      </p>
      <p v-if="!loading && !failed && !filtered.length">
        {{
          wording(
            'Start with a listing or a new site. Compare rents, see who is open nearby and plan a visit.',
            'Започнете с обява или нов обект. Сравнете наемите, вижте кои места работят наблизо и планирайте оглед.',
          )
        }}
      </p>
      <p v-if="loading && !rows.length" role="status">{{ tr('Loading…') }}</p>
      <p v-if="unreadable" role="alert">
        {{ tr('Some sites could not be read and were left unchanged.') }} ·
        {{ unreadable }}
      </p>
      <p v-if="failed || !owner" role="alert">
        {{ tr('Could not load sites. Check your sign-in and connection.') }}
        <button @click="load">{{ tr('Retry') }}</button>
      </p>
      <div v-for="{ id, data } in filtered" :key="id" class="site-line">
        <input
          v-model="selected"
          type="checkbox"
          :value="id"
          :aria-label="tr('Compare') + ' · ' + data.name"
          :disabled="chosen.length >= 5 && !selected.includes(id)"
        />
        <div>
          <strong
            ><b v-if="selected.includes(id)"
              >{{ selected.indexOf(id) + 1 }} · </b
            >{{ data.name }}</strong
          >
          · {{ tr(stages[data.stage]) }}
          <small>{{
            [
              data.district,
              data.branch ? wording('Existing branch', 'Действащ обект') : '',
              data.format,
              data.location.point
                ? tr(
                    evidenceOptions.find(
                      (e) => e.value === data.location.evidence,
                    )!.label,
                  )
                : tr('No pin'),
              tr('Linked listings') + ' ' + data.sources.length,
              recurring(data.costs) != null
                ? '€' + recurring(data.costs) + tr('/mo')
                : '',
            ]
              .filter(Boolean)
              .join(' · ')
          }}</small>
          <small v-if="fieldAlertCount(data.field)" class="due"
            >{{
              wording(
                'Access conflicts at fit-out or opening',
                'Ограничения при ремонт или откриване',
              )
            }}
            · {{ fieldAlertCount(data.field) }}</small
          >
          <small
            v-if="data.nextAction"
            :class="{ due: data.due && data.due <= localDay(Date.now()) }"
            >{{ data.due }} {{ data.nextAction }}</small
          >
        </div>
        <button @click="open({}, id)">{{ tr('Review site') }}</button>
      </div>
      <div v-if="chosen.length && !compare" class="bar selection">
        <button class="primary" @click="compare = true">
          {{ tr('Analyse sites') }} · {{ chosen.length }}
        </button>
        <RouterLink v-if="mapLink" :to="mapLink" target="_blank" rel="noopener"
          >{{ tr('Map link includes coordinates') }} ↗</RouterLink
        >
      </div>
    </template>
    <template v-else>
      <p v-if="failed" role="alert">
        {{ tr('Could not load sites. Check your sign-in and connection.') }}
      </p>
      <p v-if="error && !draft" role="alert">{{ tr(error) }}</p>
      <SiteDecision
        :rows="chosen"
        :portfolio="portfolio"
        :saving="saving"
        @save-plan="savePlan"
        @review="(id) => open({}, id)"
        @scout="(seed) => open(seed)"
        @close="closeComparison"
      />
    </template>
  </section>
  <Teleport to="body">
    <dialog
      ref="dialog"
      class="site-dialog"
      :aria-label="tr('Retail sites')"
      @cancel.prevent="close"
    >
      <form @submit.prevent="submit">
        <header class="bar">
          <h2>{{ tr(draft?.revision ? 'Review site' : 'Save as site') }}</h2>
          <button type="button" :disabled="saving" @click="close">
            {{ tr('Close ×') }}
          </button>
        </header>
        <p>
          {{
            tr(
              localMode
                ? 'Local preview. Saved on this browser only.'
                : 'Private to your account. Shared across rental and sale views.',
            )
          }}
        </p>
        <p v-if="loading" role="status">{{ tr('Loading…') }}</p>
        <p v-else-if="failed" role="alert">
          {{ tr('Could not load sites. Check your sign-in and connection.') }}
          <button type="button" @click="open(pending, pendingId)">
            {{ tr('Retry') }}
          </button>
        </p>
        <template v-else-if="draft">
          <fieldset :disabled="saving">
            <SiteEditor
              ref="editor"
              v-model="draft.data"
              :searches="searches ?? []"
            />
          </fieldset>
          <footer class="bar">
            <p v-if="error" role="alert">{{ tr(error) }}</p>
            <button
              type="submit"
              class="primary"
              :disabled="saving || editor?.checking || editor?.residential"
            >
              {{ tr(saving ? 'Saving…' : 'Save site') }}
            </button>
            <button type="button" :disabled="saving" @click="close">
              {{ tr('Cancel') }}
            </button>
          </footer>
        </template>
        <template v-else>
          <p>{{ pending.source?.label }}</p>
          <label
            >{{ tr('Link to a site only after checking the unit') }}
            <select v-model="target">
              <option value="">{{ tr('New site') }}</option>
              <option v-for="r in rows" :key="r.id" :value="r.id">
                {{
                  [
                    r.data.name,
                    r.data.district,
                    r.data.location.unit,
                    tr(stages[r.data.stage]),
                  ]
                    .filter(Boolean)
                    .join(' · ')
                }}
              </option>
            </select>
          </label>
          <button type="button" class="primary" @click="edit(target)">
            {{ tr(target ? 'Link listing' : 'New site') }}
          </button>
        </template>
      </form>
    </dialog>
    <div
      v-if="failed && !visible && !dialog?.open"
      class="site-saved"
      role="alert"
    >
      {{ tr('Could not load sites. Check your sign-in and connection.') }}
      <button @click="failed = false">{{ tr('Close ×') }}</button>
    </div>
    <div v-if="saved" class="site-saved" role="status">
      <RouterLink v-if="!visible" to="/business/sites"
        >{{
          wording('Saved to retail sites', 'Запазено в търговски обекти')
        }}
        →</RouterLink
      >
      <span v-else>{{ wording('Site saved', 'Обектът е запазен') }}</span> ·
      {{ saved }}
      <button @click="saved = ''">{{ tr('Close ×') }}</button>
    </div>
  </Teleport>
</template>
<style scoped>
.site-book {
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 12px;
  margin-bottom: 20px;
  min-width: 0;
}
.site-line {
  display: flex;
  align-items: center;
  gap: 12px;
  border-top: 1px solid var(--line);
  padding: 12px 0;
}
.selection {
  position: sticky;
  bottom: 10px;
  padding: 10px 0;
  background: var(--color-background, #1d1b19);
  z-index: 1;
}
.site-line > div {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.site-line strong {
  display: inline;
  font-size: 15px;
  letter-spacing: normal;
}
.site-line small {
  display: block;
  line-height: 1.55;
}
.site-line input {
  height: 18px;
  width: 18px;
}
.site-line .due,
.site-line b,
.site-book a {
  color: var(--accent);
}
.site-dialog {
  box-sizing: border-box;
  width: min(704px, 96vw);
  max-height: 92dvh;
  padding: 0 20px;
  margin: auto;
  border: 1px solid #554b43;
  border-radius: 16px;
  color-scheme: dark;
  background: #231f1c;
  color: #f8f2ed;
  font: 14px/1.5 system-ui;
  overscroll-behavior: contain;
}
.site-dialog::backdrop {
  background: #0b0806a8;
}
.bar,
.site-dialog :deep(.bar),
.site-saved {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.bar h2 {
  font-size: 19px;
  margin: 0 auto 0 0;
}
.site-dialog :deep(h3) {
  margin: 0;
  font-size: 16px;
}
.site-dialog :deep(p) {
  color: #cfc4ba;
  margin: 6px 0 12px;
  overflow-wrap: anywhere;
}
.site-dialog header,
.site-dialog footer {
  position: sticky;
  padding: 14px 0;
  background: #231f1c;
  z-index: 2;
}
.site-dialog header {
  top: 0;
  border-bottom: 1px solid #49433f;
}
.site-dialog footer {
  bottom: 0;
  border-top: 1px solid #49433f;
}
.site-dialog fieldset {
  border: 0;
  padding: 0;
  margin: 0;
  min-width: 0;
}
.site-dialog :deep(label) {
  display: grid;
  gap: 4px;
  font-size: 13px;
  font-weight: 500;
  margin: 10px 0;
}
.site-dialog :deep(:is(input:not([type='checkbox']), textarea, select)) {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 9px;
  color: #fff;
  font: inherit;
  font-size: 14px;
  border-radius: 7px;
  background: #171513;
  border: 1px solid #554b43;
}
.site-dialog :deep(input[type='checkbox']) {
  height: 17px;
  width: 17px;
  accent-color: var(--color-accent);
}
.site-dialog :deep([role='alert']),
.site-dialog :deep(input[aria-invalid='true']) {
  color: #ffb193;
}
.site-dialog :deep(a),
.site-saved a {
  color: var(--color-accent);
}
.site-dialog :deep(button:not(.maplibregl-ctrl-group button)),
.site-saved button {
  border-radius: 8px;
  border: 1px solid #61564e;
  padding: 8px 12px;
  cursor: pointer;
  font: inherit;
  color: inherit;
  background: #342d28;
}
.site-book button.primary,
.site-dialog form button.primary {
  background: var(--color-accent);
  color: #201913;
  font-weight: 650;
}
.site-dialog :deep(button:hover) {
  filter: brightness(1.2);
}
.site-saved {
  position: fixed;
  bottom: 22px;
  left: 50%;
  transform: translateX(-50%);
  box-shadow: 0 6px 28px #0006;
  z-index: 2000;
  border-radius: 10px;
  background: #25211e;
  color: white;
  padding: 12px;
  overflow-wrap: anywhere;
}
@media (max-width: 500px) {
  .site-dialog {
    padding: 0 12px;
  }
  .site-line {
    gap: 7px;
  }
}
</style>
