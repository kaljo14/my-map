<script setup lang="ts">
import { computed } from 'vue'
import { tr } from '@/language'
import { businessLabel, needsReview, observationDate, sportGroup, webLink, wording } from '@/composables/businessEvidence'
import type { Place } from '@/api/places'

const props = defineProps<{ shop: Place; category: string; canDelete: boolean }>()
defineEmits<{ delete: [shop: Place] }>()
const website = computed(() => webLink(props.shop.website))
const directions = computed(() => webLink(props.shop.google_maps_url) ??
  'https://www.google.com/maps/search/?api=1&query=' + props.shop.lat + ',' + props.shop.lng)
const categoryLabel = computed(() => props.category !== 'gym' ? businessLabel(props.category) :
  sportGroup(props.shop) === 'fitness' ? wording('Gym tag', 'Фитнес') :
    wording('Sports · specific type unknown', 'Спорт · неизвестен вид'))
</script>

<template>
  <article class="business">
    <strong>{{ categoryLabel }}</strong>
    <h3>{{ shop.name || categoryLabel }}</h3>
    <p v-if="shop.address">{{ shop.address }}</p>
    <p class="seen">
      Lonctus · {{ wording('Last seen', 'Последно засечен') }} {{ observationDate(shop.scraped_at) }}
      <b v-if="needsReview(shop.scraped_at, 180)">{{ wording('Needs review', 'За проверка') }}</b>
    </p>
    <p>{{ wording('Marked operational in the directory. Check opening hours before visiting.',
      'Отбелязан като работещ в указателя. Проверете работното време преди посещение.') }}</p>
    <details v-if="shop.rating || shop.formatted_phone_number || shop.services?.length">
      <summary>{{ wording('Saved details · date unknown', 'Запазени данни · неизвестна дата') }}</summary>
      <p v-if="shop.rating">★ {{ shop.rating }} / 5 <span v-if="shop.user_ratings_total">· {{ shop.user_ratings_total }} {{ $t('map.popup.reviews') }}</span></p>
      <p v-if="shop.formatted_phone_number"><a :href="'tel:' + shop.formatted_phone_number.replace(/[^+0-9]/g, '')">{{ shop.formatted_phone_number }}</a></p>
      <p v-if="shop.services?.length">{{ shop.services.slice(0, 4).join(' · ') }}</p>
    </details>
    <nav>
      <a v-if="website" :href="website" target="_blank" rel="noopener noreferrer">{{ $t('map.popup.website') }} ↗</a>
      <a :href="directions" target="_blank" rel="noopener noreferrer">Google Maps ↗</a>
    </nav>
    <button v-if="canDelete" type="button" @click="$emit('delete', shop)">{{ tr('Delete') }}</button>
  </article>
</template>

<style scoped>
.business { width: min(258px, 67vw); max-height: 47vh; overflow-y: auto; overflow-wrap: anywhere; font: 13px/1.45 system-ui, sans-serif; color: #475569; }
h3 { font-weight: 700; font-size: 16px; color: #172033; line-height: 1.3; margin-top: 6px; }
strong, a { color: #075e57; font-weight: 650; }
p { margin: 6px 0; }
.seen { font-size: 12px; color: #334155; border-top: 1px solid #dfe5eb; padding-top: 9px; }
b { display: block; color: #944408; }
summary { cursor: pointer; color: #334155; padding: 8px 0; }
nav { display: flex; flex-wrap: wrap; gap: 8px; }
nav a { flex: 1 1 auto; background: #edf6f5; border-radius: 6px; padding: 12px 6px; text-align: center; }
button { margin-top: 8px; color: #a32828; cursor: pointer; font-size: 12px; padding: 6px 0; background: transparent; border: 0; }
</style>
