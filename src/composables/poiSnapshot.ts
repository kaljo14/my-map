import { lang } from '@/language'
import { businessSelector } from '@/businessSelector'
import type { ExpressionSpecification } from 'maplibre-gl'
import { wording } from './businessEvidence'

// The table is versioned to keep a cached tile and its evidence date together.
export const poiMinZoom = 12
export const poiSource = 'sofia_pois_20261219'
export const poiCoverage = () => wording(
  '19 Dec 2026 · Sofia · nodes only · partial coverage',
  '19.12.2026 · София · само точки · частично покритие',
)
export const poiCategories = {
  food: ['Food & drink', 'Храни и напитки'],
  retail: ['Shops & services', 'Магазини и услуги'],
  education: ['Education', 'Образование'],
  health: ['Health & veterinary', 'Здравни и ветеринарни'],
  finance: ['Finance & post', 'Финанси и пощи'],
  culture: ['Culture & tourism', 'Култура и туризъм'],
  leisure: ['Leisure', 'Свободно време'],
  other: ['Other', 'Други'],
} as const
export type PoiCategory = keyof typeof poiCategories

// The Sofia extract groups car washes under Other, hotels under Culture and
// gyms under Leisure. Restrict mixed categories by the actual source tags.
const communityCategories: PoiCategory[] = ['education', 'health', 'culture', 'leisure', 'other']

export function visiblePoiCategory(key: string, business = businessSelector): key is PoiCategory {
  return Object.hasOwn(poiCategories, key) && (business || communityCategories.includes(key as PoiCategory))
}

export const communityPoiFilter: ExpressionSpecification = [
  'all',
  ['in', ['get', 'category'], ['literal', communityCategories]],
  ['==', ['coalesce', ['get', 'shop'], ''], ''],
  ['any',
    ['==', ['get', 'category'], 'health'],
    ['in', ['get', 'amenity'], ['literal', [
      'school', 'university', 'college', 'library', 'kindergarten', 'childcare', 'faculty',
      'arts_centre', 'auditorium', 'community_centre', 'theatre', 'stage', 'recreation_ground',
      'bench', 'bicycle_parking', 'charging_station', 'clock', 'courthouse', 'drinking_water',
      'fire_station', 'fountain', 'parking', 'parking_entrance', 'parking_space', 'place_of_worship',
      'police', 'recycling', 'shelter', 'social_facility', 'taxi', 'ticket_validator', 'toilets',
      'townhall', 'waste_basket', 'waste_disposal',
    ]]],
    ['in', ['get', 'tourism'], ['literal', [
      'artwork', 'information', 'museum', 'picnic_site', 'viewpoint',
    ]]],
    ['in', ['get', 'leisure'], ['literal', [
      'dog_park', 'fitness_station', 'garden', 'park', 'picnic_table', 'pitch', 'playground',
    ]]],
  ],
]

export function poiCategory(key: string) {
  const labels = Object.hasOwn(poiCategories, key) ? poiCategories[key as PoiCategory] : poiCategories.other
  return wording(labels[0], labels[1])
}

const localTypes: Record<string, string> = {
  supermarket: 'Супермаркет', convenience: 'Квартален магазин', deli: 'Деликатеси',
  greengrocer: 'Плодове и зеленчуци', grocery: 'Хранителен магазин',
  cafe: 'Кафене', restaurant: 'Ресторант', fast_food: 'Бързо хранене', pharmacy: 'Аптека',
  bench: 'Пейка', waste_disposal: 'Контейнер за отпадъци', waste_basket: 'Кошче за отпадъци',
  recycling: 'Разделно събиране', parking: 'Паркинг', parking_entrance: 'Вход на паркинг',
  playground: 'Детска площадка', drinking_water: 'Питейна вода', hairdresser: 'Фризьорски салон',
}

export function poiDetails(p: Record<string, unknown>, lng: number, lat: number) {
  const tags = ['amenity', 'shop', 'tourism', 'leisure'].flatMap(key => {
    const value = p[key]
    if (typeof value !== 'string' || !value) return []
    if (value === 'yes') return [key === 'shop' ? wording('Shop', 'Магазин') : key]
    if (lang.value === 'bg' && Object.hasOwn(localTypes, value)) return [localTypes[value]!]
    return [value.replaceAll('_', ' ')]
  })
  const label = tags[0]
  const name = typeof p.name === 'string' && p.name.trim() ? p.name.trim() :
    label ? label[0]!.toUpperCase() + label.slice(1) : wording('Unnamed place', 'Обект без име')
  const id = String(p.osm_id)
  const url = /^[1-9]\d*$/.test(id)
    ? 'https://www.openstreetmap.org/node/' + id
    : 'https://www.openstreetmap.org/?mlat=' + lat + '&mlon=' + lng + '&zoom=19'
  return { name, url, category: String(p.category), tags: tags.filter(tag => tag.toLowerCase() !== name.toLowerCase()) }
}
