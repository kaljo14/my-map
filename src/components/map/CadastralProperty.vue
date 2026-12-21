<script setup lang="ts">
import MapLoader from '@/components/ui/MapLoader.vue'
import { computed, ref, shallowRef, watch } from 'vue'
import { footprint, type Location } from '@/composables/buildingPicker'
import { useI18n } from 'vue-i18n'
import {
  getCadastralBuilding,
  type CadastralBuilding,
  type CadastralBuildingKey,
  type CadastralUnit,
} from '@/api/cadastre'

const props = defineProps<{
  building: CadastralBuildingKey
  active: boolean
  initial?: CadastralBuilding
  initialUnit?: string
  linkedUnits: string[]
}>()
const emit = defineEmits<{
  address: [string | undefined]
  floor: [GeoJSON.Feature[]]
}>()
const { t, n, locale } = useI18n()
const detail = shallowRef<CadastralBuilding>()
const unitId = ref('')
const floor = ref('')
const failed = ref(false)
const retry = ref(0)

watch(
  [() => props.building, retry],
  async ([key], _, onCleanup) => {
    const task = new AbortController()
    onCleanup(() => task.abort())
    detail.value = undefined
    unitId.value = ''
    floor.value = ''
    failed.value = false
    emit('address', undefined)
    try {
      const data =
        props.initial ??
        (await getCadastralBuilding(key, AbortSignal.any([task.signal, AbortSignal.timeout(10000)])))
      if (task.signal.aborted) return
      detail.value = data
      if (props.initialUnit && data.units.some((u) => u.id === props.initialUnit))
        unitId.value = props.initialUnit
      emit('address', data.address)
    } catch {
      if (!task.signal.aborted) failed.value = true
    }
  },
  { immediate: true },
)

const units = computed(() => {
  const collator = new Intl.Collator(locale.value, {
    numeric: true,
    sensitivity: 'base',
  })
  return [...(detail.value?.units ?? [])].sort(
    (a, b) =>
      collator.compare(a.entrance ?? '', b.entrance ?? '') ||
      collator.compare(a.floor ?? '', b.floor ?? '') ||
      collator.compare(a.number ?? '', b.number ?? '') ||
      collator.compare(a.id, b.id),
  )
})
const unit = computed(() => units.value.find((item) => item.id === unitId.value))

function levels(item: CadastralUnit) {
  return item.shapes?.map((s) => s.floor || '?') ?? []
}
const floors = computed(() =>
  [...new Set(units.value.flatMap(levels))].sort(
    (a, b) => Number(a) - Number(b) || a.localeCompare(b, locale.value, { numeric: true }),
  ),
)
const visible = computed(() =>
  floor.value ? units.value.filter((item) => levels(item).includes(floor.value)) : units.value,
)
const displayedFloor = computed(
  () =>
    floor.value ||
    (unit.value && levels(unit.value)[0]) ||
    floors.value.find((f) => Number(f) >= 1) ||
    floors.value[0],
)
const plan = computed(() => {
  const level = displayedFloor.value
  return visible.value.flatMap((item) =>
    (item.shapes ?? [])
      .filter((shape) => (shape.floor || '?') === level)
      .map((shape) => ({
        type: 'Feature' as const,
        geometry: shape.geometry,
        properties: {
          id: item.id,
          rented: props.linkedUnits.includes(item.id),
          selected: item.id === unitId.value,
        },
      })),
  )
})
watch([plan, () => props.active], () => emit('floor', props.active ? plan.value : []), { immediate: true })
watch(unit, (value) => emit('address', value?.address || detail.value?.address))
function pick(point: Location) {
  const hit = plan.value.find((f) => footprint(f.geometry, point))
  if (!hit) return false
  unitId.value = hit.properties.id
  return true
}
function choose(id: string) {
  if (!units.value.some((u) => u.id === id)) return
  floor.value = ''
  unitId.value = id
}
defineExpose({ pick, unit, choose, units })

function usage(item: CadastralUnit) {
  return item.kind === 'other' && item.purpose ? item.purpose : t('cadastre.' + item.kind)
}
function label(item: CadastralUnit) {
  return [
    props.linkedUnits.includes(item.id) && '● Rental',
    usage(item),
    item.entrance && t('cadastre.entranceValue', { value: item.entrance }),
    item.floor && t('cadastre.floorValue', { value: item.floor }),
    item.number && t('cadastre.numberValue', { value: item.number }),
    item.area != null && n(item.area) + ' m²',
    item.id,
  ]
    .filter(Boolean)
    .join(' · ')
}
</script>

<template>
  <div class="cadastral-property">
    <label v-if="floors.length" class="field">
      {{ t('cadastre.floor') }}
      <select v-model="floor" @change="unitId = ''">
        <option value="">{{ t('cadastre.allFloors') }}</option>
        <option v-for="level in floors" :key="level" :value="level">
          {{ level }}
        </option>
      </select>
      <small>{{
        t('cadastre.pickFloor', {
          value: displayedFloor,
        })
      }}</small>
    </label>
    <label class="field">
      {{ t('cadastre.property') }} ({{ visible.length }})
      <select v-model="unitId" :disabled="!units.length">
        <option value="">{{ t('cadastre.overview') }}</option>
        <option v-for="item in visible" :key="item.id" :value="item.id">
          {{ label(item) }}
        </option>
      </select>
    </label>
    <button v-if="failed" type="button" @click="retry++">
      {{ t('cadastre.retryDetails') }}
    </button>
    <MapLoader v-else-if="!detail" variant="inline" :label="t('cadastre.loadingDetails')" />
    <p v-else-if="!units.length">{{ t('cadastre.noUnits') }}</p>
    <p v-if="unit?.address || detail?.address" class="address">
      {{ unit?.address || detail?.address }}
    </p>
    <dl>
      <dt>{{ t('cadastre.buildingId') }}</dt>
      <dd>{{ building.building_id }}</dd>
      <template v-if="detail && !unit">
        <template v-if="detail.purpose"
          ><dt>{{ t('cadastre.use') }}</dt>
          <dd>{{ detail.purpose }}</dd></template
        >
        <template v-if="detail.floors"
          ><dt>{{ t('cadastre.floors') }}</dt>
          <dd>{{ detail.floors }}</dd></template
        >
        <template v-if="detail.footprint_area"
          ><dt>{{ t('cadastre.footprint') }}</dt>
          <dd>{{ n(detail.footprint_area) }} m²</dd></template
        >
      </template>
    </dl>
    <template v-if="detail">
      <dl v-if="unit" aria-live="polite">
        <dt>{{ t('cadastre.unitId') }}</dt>
        <dd>{{ unit.id }}</dd>
        <dt>{{ t('cadastre.use') }}</dt>
        <dd>{{ usage(unit) }}</dd>
        <template v-if="unit.entrance"
          ><dt>{{ t('cadastre.entrance') }}</dt>
          <dd>{{ unit.entrance }}</dd></template
        >
        <template v-if="unit.floor"
          ><dt>{{ t('cadastre.floor') }}</dt>
          <dd>{{ unit.floor }}</dd></template
        >
        <template v-if="unit.number"
          ><dt>{{ t('cadastre.number') }}</dt>
          <dd>{{ unit.number }}</dd></template
        >
        <template v-if="unit.area != null"
          ><dt>{{ t('cadastre.area') }}</dt>
          <dd>{{ n(unit.area) }} m²</dd></template
        >
        <template v-else
          ><dt>{{ t('cadastre.area') }}</dt>
          <dd>{{ t('cadastre.unknown') }}</dd></template
        >
      </dl>
      <p class="source">{{ detail.source }} · {{ detail.effective_date }}</p>
    </template>
  </div>
</template>

<style scoped>
.cadastral-property,
.field {
  display: grid;
  gap: 8px;
  font-size: 0.84rem;
  min-width: 0;
}
p {
  margin: 0;
}
.source {
  font-size: 0.72rem;
}
.address {
  font-weight: 600;
}
.source,
dt,
.field {
  color: var(--color-muted-light);
}
dl {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr);
  gap: 4px 12px;
  margin: 0;
}
dd {
  margin: 0;
  overflow-wrap: anywhere;
}
select {
  width: 100%;
  min-width: 0;
  padding: 9px;
  font: inherit;
  color: var(--color-text);
  background: var(--color-bg-elevated);
  border: 1px solid var(--color-border);
  border-radius: 8px;
}
select:disabled {
  opacity: 0.6;
}
</style>
