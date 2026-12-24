<script setup lang="ts">
import { tr } from '@/language'
import { computed, ref, watch } from 'vue'
import {
  category,
  listingPhotos,
  offerImages,
  type AddressOffer,
} from '@/api/adresLocations'

const props = defineProps<{
  offer: AddressOffer
  thumbnail?: boolean
  interactive?: boolean
  sale?: boolean
  oblast?: boolean
}>()
const viewer = ref<HTMLDialogElement>()
const expanded = ref(false)
const loading = ref(false)
const index = ref(0)
const failed = ref(new Set<string>())
const detail = ref<string[]>([])
const label = computed(
  () =>
    [props.offer.property_type && tr(category(props.offer)), props.offer.neighborhood]
      .filter(Boolean)
      .join(' · ') || tr('Property'),
)
const catalogue = computed(() => offerImages(props.offer))
const photos = computed(() => {
  const available = detail.value.filter((url) => !failed.value.has(url))
  return available.length
    ? available
    : catalogue.value.filter((url) => !failed.value.has(url))
})
const src = computed(() => photos.value[index.value])
// Active cards may contain just the cover and a fallback preview.
const archived = computed(() =>
  ['withdrawn', 'historical'].includes(props.offer.lifecycle ?? ''),
)
const showCount = computed(() => archived.value || detail.value.length > 0)
const count = computed(() => photos.value.length)
const identity = computed(() =>
  [
    props.sale,
    props.oblast,
    props.offer.source,
    props.offer.offer_id,
    props.offer.url,
  ].join(':'),
)
watch(identity, () => {
  viewer.value?.close()
  expanded.value = false
  index.value = 0
  detail.value = []
  failed.value.clear()
})
const shouldLoad = computed(() => !props.thumbnail || expanded.value)
watch(
  [identity, shouldLoad],
  async (_, __, cleanup) => {
    loading.value = false
    if (
      !shouldLoad.value ||
      detail.value.length ||
      !props.offer.source ||
      archived.value
    )
      return
    const controller = new AbortController()
    cleanup(() => controller.abort())
    loading.value = true
    try {
      const urls = await listingPhotos(
        props.offer,
        !!props.sale,
        !!props.oblast,
        controller.signal,
      )
      if (!controller.signal.aborted && urls.length) {
        detail.value = urls
        index.value = Math.min(index.value, Math.max(0, count.value - 1))
      }
    } catch {
      // The catalogue is still usable when a portal is unavailable.
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  },
  { immediate: true },
)

watch(
  [index, expanded, count],
  () => {
    viewer.value
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  },
  { flush: 'post' },
)

function move(step: number) {
  if (count.value)
    index.value = (index.value + step + count.value) % count.value
}
function broken(event: Event) {
  failed.value.add((event.target as HTMLImageElement).src)
  if (index.value >= count.value) index.value = 0
}
function open() {
  expanded.value = true
  viewer.value?.showModal()
}
let start = 0
function swipe(event: TouchEvent) {
  const dx = (event.changedTouches[0]?.clientX ?? start) - start
  if (Math.abs(dx) > 48) move(dx < 0 ? 1 : -1)
}
</script>

<template>
  <span
    v-if="src || (!thumbnail && loading)"
    class="gallery"
    :class="{ thumbnail }"
    @keydown.left.prevent.stop="move(-1)"
    @keydown.right.prevent.stop="move(1)"
  >
    <component
      :is="thumbnail && !interactive ? 'span' : 'button'"
      class="preview"
      :aria-label="
        thumbnail && !interactive ? undefined : tr('Open photos of ') + label
      "
      @click="(!thumbnail || interactive) && open()"
    >
      <img
        v-if="src"
        :key="src"
        :src="src"
        :alt="thumbnail ? '' : label"
        loading="lazy"
        decoding="async"
        referrerpolicy="no-referrer"
        @error="broken"
      />
      <span
        v-if="loading || (showCount && (count > 1 || !thumbnail))"
        class="badge"
        >{{ loading ? tr('Loading…') : index + 1 + ' / ' + count }}</span
      >
    </component>
    <template v-if="!thumbnail && count > 1">
      <button class="prev" :aria-label="tr('Previous photo')" @click="move(-1)">
        ‹
      </button>
      <button class="next" :aria-label="tr('Next photo')" @click="move(1)">›</button>
    </template>
  </span>
  <button
    v-else-if="interactive && offer.lifecycle === 'active'"
    class="find-photos"
    @click="open"
  >
    {{ tr('View photos') }}
  </button>
  <Teleport v-if="!thumbnail || interactive" to="body">
    <dialog
      ref="viewer"
      class="photo-viewer"
      :aria-label="label"
      @close="expanded = false"
      @click.self="viewer?.close()"
      @keydown.esc.stop
      @keydown.left.prevent.stop="move(-1)"
      @keydown.right.prevent.stop="move(1)"
    >
      <template v-if="expanded">
        <header>
          <span>{{ tr(label) }}</span
          ><button :aria-label="tr('Close photos')" autofocus @click="viewer?.close()">
            ×
          </button>
        </header>
        <div
          class="stage"
          @touchstart.passive="start = $event.touches[0]?.clientX ?? 0"
          @touchend.passive="swipe"
        >
          <img
            v-if="src"
            :key="src"
            :src="src"
            :alt="label"
            referrerpolicy="no-referrer"
            @error="broken"
          />
          <span v-else>{{
            loading ? tr('Loading photos…') : tr('Photos unavailable')
          }}</span>
          <template v-if="count > 1">
            <button class="prev" :aria-label="tr('Previous photo')" @click="move(-1)">
              ‹
            </button>
            <button class="next" :aria-label="tr('Next photo')" @click="move(1)">
              ›
            </button>
          </template>
        </div>
        <footer aria-live="polite">
          {{
            loading
              ? tr('Loading gallery…')
              : count
                ? index + 1 + ' / ' + count
                : ''
          }}
        </footer>
        <nav v-if="count > 1" :aria-label="tr('Choose a photo')">
          <button
            v-for="(url, i) in photos"
            :key="url"
            :aria-label="tr('Photo ') + (i + 1)"
            :aria-current="index === i"
            @click="index = i"
          >
            <!-- Portals often provide only full-size files. Keep distant
                 positions selectable without downloading the whole strip. -->
            <img
              v-if="Math.abs(i - index) <= 1"
              :src="url"
              decoding="async"
              fetchpriority="low"
              alt=""
              loading="lazy"
              referrerpolicy="no-referrer"
              @error="broken"
            />
            <span v-else>{{ i + 1 }}</span>
          </button>
        </nav>
      </template>
    </dialog>
  </Teleport>
</template>

<style scoped>
.find-photos {
  float: left;
  margin-right: 8px;
  font-size: 12px;
  text-decoration: underline;
}
.gallery {
  display: block;
  position: relative;
  margin: 10px 0;
  border-radius: 9px;
  overflow: hidden;
  background: #15202b;
}
.gallery.thumbnail {
  float: left;
  width: min(27%, 92px);
  margin: 2px 12px 4px 0;
  border-radius: 6px;
}
.gallery button,
.photo-viewer button {
  display: grid;
  place-items: center;
  background: #101923cc;
  color: white;
  border: 0;
  border-radius: 50%;
  width: 40px;
  height: 40px;
  padding: 0;
  cursor: pointer;
  font: 28px/1 system-ui;
}
.gallery .preview {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 16/10;
  cursor: zoom-in;
  border-radius: 0;
}
.thumbnail .preview {
  aspect-ratio: 4/3;
  cursor: pointer;
}
img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.thumbnail img,
nav img {
  object-fit: cover;
}
.badge {
  position: absolute;
  bottom: 5px;
  right: 5px;
  background: #081421cf;
  color: white;
  border-radius: 5px;
  padding: 3px 6px;
  font: 600 11px/1.2 system-ui;
}
.prev,
.next {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
}
.prev {
  left: 6px;
}
.next {
  right: 6px;
}
.photo-viewer {
  margin: auto;
  padding: 14px;
  border: 0;
  border-radius: 14px;
  box-sizing: border-box;
  width: min(96vw, 1200px);
  max-width: 100vw;
  max-height: 98dvh;
  background: #0d141d;
  color: #f8fafc;
  font: 14px/1.4 system-ui;
}
.photo-viewer::backdrop {
  background: #030812e6;
}
header,
footer,
nav {
  display: flex;
  align-items: center;
  gap: 8px;
}
header {
  justify-content: space-between;
  padding-bottom: 8px;
}
header button {
  flex: none;
}
.stage {
  display: grid;
  place-items: center;
  position: relative;
  height: max(160px, calc(93dvh - 186px));
  touch-action: pan-y pinch-zoom;
}
.stage img {
  position: absolute;
  inset: 0;
}
footer {
  justify-content: center;
  padding: 7px;
  font-variant-numeric: tabular-nums;
}
nav {
  overflow-x: auto;
  padding: 2px;
}
.photo-viewer nav button {
  flex: 0 0 74px;
  font-size: 15px;
  height: 54px;
  border-radius: 6px;
  overflow: hidden;
  opacity: 0.65;
}
nav button[aria-current='true'],
nav button:hover {
  opacity: 1;
  outline: 2px solid white;
}
button:focus-visible {
  outline: 3px solid #65d8ff;
  outline-offset: -3px;
}
</style>
