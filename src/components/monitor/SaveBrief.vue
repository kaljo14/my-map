<script setup lang="ts">
import { retailPreview as previewEnabled } from '@/retailPreview'
import { computed, ref, watch } from 'vue'
import { tr } from '@/language'
import { districtKey } from '@/api/districts'
import type { Filters } from '@/api/monitor'
import DistrictSelect from '@/components/ui/DistrictSelect.vue'
import { makeBrief, briefError } from './searchBrief'
import { initialReviewStart, type SavedSearch } from './useReview'

const props = defineProps<{ filters: Filters; districts: string[]; searches: SavedSearch[]; storageError: boolean; oblast?: boolean }>()
const retailPreview = computed(() => previewEnabled && !props.oblast)
const emit = defineEmits<{ save: [brief: SavedSearch]; facets: []; watchlist: [] }>()
const name = ref('')
const format = ref('')
const requirements = ref('')
const extra = ref<string[]>([])
const open = ref(false)
const saved = ref(false)
const brief = computed(() => makeBrief(name.value, props.filters, extra.value, format.value, requirements.value))
const available = computed(() => {
  const selected = new Set(brief.value.districts.map(districtKey))
  return props.districts.filter((d) => !selected.has(districtKey(d)))
})
const error = computed(() => (name.value.trim() ? briefError(props.searches, brief.value) : ''))
watch(
  () => props.filters.district,
  (d) => {
    extra.value = extra.value.filter((name) => districtKey(name) !== districtKey(d))
  },
)
function save() {
  if (!name.value.trim() || error.value) return
  emit('save', { ...brief.value, id: crypto.randomUUID(), since: initialReviewStart() })
  name.value = format.value = requirements.value = ''
  extra.value = []
  open.value = false
  saved.value = true
}
</script>

<template>
  <form class="save-brief" :style="retailPreview ? undefined : { display: 'contents' }" @submit.prevent="save">
    <input
      v-model="name"
      required
      maxlength="80"
      :placeholder="tr('Search name')"
      :aria-label="tr('Search name')"
      @input="saved = false"
    />
    <button v-if="retailPreview" type="button" :aria-expanded="open" @click="open = !open">
      {{ tr('Search brief') }} {{ open ? '−' : '+' }}
      <span v-if="!open && (extra.length || format.trim() || requirements.trim())">✓</span>
    </button>
    <button :disabled="!name.trim() || !!error">{{ tr('Save property filters') }}</button>
    <button v-if="retailPreview && saved && !storageError" type="button" @click="emit('watchlist')">
      {{ tr('Saved · Open Watchlist →') }}
    </button>
    <div v-if="open" class="details">
      <div>
        <small>{{ tr('Add neighborhood') }}</small>
        <DistrictSelect
          add-only
          model-value=""
          :names="available"
          @open="emit('facets')"
          @update:model-value="extra.push($event)"
        />
        <div class="chips">
          <span v-if="filters.district">{{ filters.district }}</span>
          <span v-else-if="!extra.length">{{ tr('All neighborhoods') }}</span>
          <button
            v-for="d in extra"
            :key="d"
            type="button"
            :aria-label="tr('Remove ') + d"
            @click="extra = extra.filter((n) => n !== d)"
          >
            {{ d }} ×
          </button>
        </div>
      </div>
      <label
        >{{ tr('Business format') }}
        <input v-model="format" maxlength="80" :placeholder="tr('Bakery, pharmacy, showroom…')" />
      </label>
      <label
        >{{ tr('Hard requirements') }}
        <textarea
          v-model="requirements"
          rows="2"
          maxlength="600"
          :placeholder="tr('Street entrance, extraction duct, deliveries…')"
        ></textarea>
      </label>
      <small>{{
        tr(
          'The saved search includes the current filters and any extra neighborhoods. Format and requirements stay on this browser for manual checks. The first review covers seven days.',
        )
      }}</small>
    </div>
    <small v-if="error" role="alert">{{ tr(error) }}</small>
  </form>
</template>

<style scoped>
.save-brief {
  display: flex;
  flex: 1 1 100%;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
  border-top: 1px solid var(--line);
  padding-top: 12px;
  margin-top: 4px;
  grid-column: 1 / -1;
}
.details {
  display: grid;
  width: 100%;
  gap: 12px;
  padding: 8px 0;
  grid-template-columns: repeat(auto-fit, minmax(min(224px, 100%), 1fr));
}
.details label,
.details > div {
  display: grid;
  align-content: start;
  gap: 6px;
  min-width: 0;
  font-size: 13px;
}
.details :is(input, textarea) {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
}
.details > small {
  grid-column: 1 / -1;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  font-size: 13px;
}
.save-brief .chips button {
  color: var(--accent);
  padding: 5px 8px;
}
.save-brief [role='alert'] {
  color: var(--accent);
}
@media (max-width: 580px) {
  .save-brief > input {
    flex: 1 0 100%;
  }
  .save-brief > button {
    flex: 1;
  }
}
</style>
