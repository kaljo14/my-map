import { category, type AddressOffer } from '@/api/adresLocations'
import type { Event, MarketPage } from '@/api/monitor'
import { lang } from '@/language'

// GeoPulse uses exact, case-sensitive category names after normalising portal
// aliases. Keep mixed-use land, standalone buildings and residential types out.
const labels = new Map<string, [string, string]>([
  ['Shop', ['Shop', 'Магазин']],
  ['Office', ['Office', 'Офис']],
  ['Заведение', ['Food service', 'Заведение']],
  ['Склад', ['Warehouse', 'Склад']],
  ['Търговско помещение', ['Commercial space', 'Търговско помещение']],
  ['Commercial building', ['Commercial building', 'Търговска сграда']],
  ['Търговски комплекс', ['Shopping complex', 'Търговски комплекс']],
  ['Bar & Restaurant', ['Bar or restaurant', 'Бар или ресторант']],
  ['Workshop / warehouse', ['Workshop or warehouse', 'Цех или склад']],
  ['Пром. помещение', ['Industrial space', 'Промишлено помещение']],
  ['Фабрика/завод', ['Factory', 'Фабрика или завод']],
  ['Автомивка', ['Car wash', 'Автомивка']],
  ['Автосервиз', ['Auto repair shop', 'Автосервиз']],
  [
    'Бензиностанция/газстанция',
    ['Fuel station', 'Бензиностанция или газстанция'],
  ],
  ['Аптека', ['Pharmacy', 'Аптека']],
  ['Клиника', ['Clinic', 'Клиника']],
  ['Лекарски кабинет', ['Medical office', 'Лекарски кабинет']],
  ['Стоматологичен кабинет', ['Dental office', 'Стоматологичен кабинет']],
  ['Банков офис', ['Bank branch', 'Банков офис']],
  ['Детски център', ['Children’s centre', 'Детски център']],
  ['Дом за възрастни хора', ['Care home', 'Дом за възрастни хора']],
  ['Фитнес зала', ['Gym', 'Фитнес зала']],
  [
    'Фризьорски/козметичен салон',
    ['Hair or beauty salon', 'Фризьорски или козметичен салон'],
  ],
  ['Спа/соларно студио', ['Spa or tanning studio', 'Спа или соларно студио']],
  ['Фотографско студио', ['Photography studio', 'Фотографско студио']],
  ['Хотел', ['Hotel', 'Хотел']],
  ['Ферма', ['Farm', 'Ферма']],
  ['Соларен парк', ['Solar park', 'Соларен парк']],
])

const allKinds = [...labels.keys()]
export const commercialTypesParam = JSON.stringify(allKinds)
const commonKinds = ['Shop', 'Office', 'Заведение', 'Склад']

// The server ORs these read-only search rules before counting, clustering
// and paging. The dropdown's available facets never broaden this scope.
export const commercialSearches = JSON.stringify(
  allKinds.map((type) => ({ type })),
)

export function commercialKind(input: string): string {
  if (typeof input !== 'string') return ''
  const kind = category({ property_type: input.trim() })
  return labels.has(kind) ? kind : ''
}

export function isCommercialOffer(
  offer: Pick<AddressOffer, 'property_type'>,
  kind = '',
) {
  const actual = commercialKind(offer.property_type ?? '')
  return !!actual && (!kind || actual === commercialKind(kind))
}

// Activity is joined to today's card by portal ID. Older observations can
// describe a previous use of that ID, including a different property type.
export function isCommercialEvent(event: Event) {
  return [event.before, event.after].every(
    (row) =>
      row?.property_type == null ||
      (typeof row.property_type === 'string' &&
        !!commercialKind(row.property_type)),
  )
}

// The benchmark and its peers come from the subject ID independently of
// inventory filters. Reject the entire benchmark if any contributor is wrong.
export function isCommercialComparison(
  subject: AddressOffer,
  page: Pick<MarketPage, 'offers' | 'comparison'>,
) {
  const kind = commercialKind(subject.property_type ?? '')
  if (!kind) return false
  if (!page.comparison) return !page.offers.length
  return (
    commercialKind(page.comparison.category) === kind &&
    page.offers.every((peer) => isCommercialOffer(peer, kind))
  )
}

export function commercialLabel(kind: string): string {
  const pair = labels.get(commercialKind(kind)) ?? [
    'All commercial properties',
    'Всички бизнес имоти',
  ]
  return pair[lang.value === 'bg' ? 1 : 0]
}

export function commercialKinds(
  facets: string[] | undefined,
  selected: string,
) {
  const available = new Set(facets?.map(commercialKind).filter(Boolean))
  if (!available.size) for (const kind of commonKinds) available.add(kind)
  // A shared link can explicitly request a category that currently has no offers.
  available.add(commercialKind(selected))
  return allKinds.filter((kind) => available.has(kind))
}
