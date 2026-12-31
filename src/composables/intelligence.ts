import type { Language } from '@/language'

export type Label = readonly [string, string]
export const say = (pair: Label, lang: Language) => pair[lang === 'bg' ? 1 : 0]
export const kinds = {
  mall: ['Shopping centres', 'Търговски центрове'],
  supermarket: ['Supermarkets', 'Супермаркети'],
  convenience: ['Convenience stores', 'Квартални магазини'],
  marketplace: ['Markets', 'Пазари'],
  department_store: ['Department stores', 'Универсални магазини'],
  school: ['Schools', 'Училища'],
  kindergarten: ['Kindergartens', 'Детски градини'],
  university: ['Universities', 'Университети'],
  college: ['Colleges', 'Колежи'],
  hospital: ['Hospitals', 'Болници'],
} as const
export const businessGroups = {
  groceries: ['Food stores', 'Хранителни магазини'],
  cafes: ['Cafés and bars', 'Кафенета и барове'],
  food: ['Restaurants and other food', 'Ресторанти и други заведения'],
  shopping: ['Other retail', 'Други магазини'],
  personal: ['Pharmacies, beauty and care', 'Аптеки, красота и грижа'],
  fitness: ['Fitness and sport', 'Фитнес и спорт'],
  cars: ['Auto services and fuel', 'Автоуслуги и горива'],
} as const
export const collisions = {
  total: ['All collisions', 'Всички ПТП'],
  major: ['Serious collisions', 'Тежки ПТП'],
  pedestrian: ['Pedestrian involved', 'С пешеходец'],
  bike: ['Cyclist involved', 'С велосипедист'],
} as const
export const streetMeasures = {
  local: ['Local activity', 'Местен поток'],
  city: ['Sofia rating', 'Оценка за София'],
  places: ['Places in 200 m', 'Обекти до 200 м'],
} as const
export type StreetMeasure = keyof typeof streetMeasures
export const footfallPlaces = [0, 10, 25, 50, 100] as const
export const footfallThresholds = [
  { value: 0, label: ['All streets', 'Всички улици'] },
  { value: 50, label: ['Moderate · 50+', 'Умерен · 50+'] },
  { value: 75, label: ['Busy · 75+', 'Силен · 75+'] },
  { value: 90, label: ['90+', '90+'] },
  { value: 95, label: ['Busiest only · 95+', 'Само най-оживените · 95+'] },
] as const
export const destinationShapes = {
  both: ['Points and areas', 'Точки и площи'],
  areas: ['Areas only', 'Само площи'],
  points: ['Points only', 'Само точки'],
} as const
export const landClasses: Label[] = [
  ['Urban fabric', 'Жилищни територии'],
  ['Commercial, industrial and public', 'Търговски, промишлени и обществени'],
  ['Transport', 'Транспорт'],
  ['Urban green and recreation', 'Озеленяване и отдих'],
  ['Woodland and natural land', 'Гори и природни територии'],
  ['Farmland', 'Земеделски земи'],
  ['Water', 'Води'],
  ['Other', 'Други'],
]
export const gridKeys = [
  'Residents100m',
  'PrimarySchools',
  'HealthAccess',
  'EVAccess',
  'TreeCover',
  'SurfaceHeat',
  'LandUse',
] as const
export const vectorKeys = [
  'StreetFootfall',
  'Destinations',
  'Crossings',
  'Entrances',
  'ParkGates',
  'RetailCandidates',
  'CollisionHistory',
  'HeritageAreas',
] as const
export const intelligenceKeys = [...vectorKeys, ...gridKeys] as const
export type GridKey = (typeof gridKeys)[number]
export type VectorKey = (typeof vectorKeys)[number]
export type IntelKey = (typeof intelligenceKeys)[number]
export const isGrid = (key: IntelKey): key is GridKey =>
  (gridKeys as readonly string[]).includes(key)
export const isAccess = (key: IntelKey) =>
  key === 'PrimarySchools' || key === 'HealthAccess' || key === 'EVAccess'
export const isShaded = (key: IntelKey) =>
  isGrid(key) || key === 'CollisionHistory'

export const collisionColors = [
  '#ffdb93',
  '#fba758',
  '#df6037',
  '#b62d3e',
  '#701435',
]
export const collisionBreaks = [1, 2, 4, 8, 16]
const osm = 'https://www.openstreetmap.org/copyright'
const eu =
  'https://ec.europa.eu/eurostat/web/gisco/geodata/geographic-accessibility'
const share = '© OpenStreetMap · 26.12.2026 · ODbL'
export const details: Record<
  IntelKey,
  {
    title: Label
    icon: string
    file: string
    source: string
    url: string
    note: Label
    zoom: number
    review: string
  }
> = {
  StreetFootfall: {
    title: ['Pedestrian traffic by street', 'Пешеходен поток по улици'],
    icon: 'directions_walk',
    file: 'footfall',
    source: 'OSM 2026 · Eurostat 2021 · WorldPop',
    url: '/intelligence/footfall/method.txt',
    zoom: 12,
    review: '2027-01-26',
    note: [
      'A dark outline marks the street with the strongest sustained walking activity within 500 m. Purple marks Sofia ratings of 90+. Local activity also shows neighbourhood hotspots in red.',
      'Тъмният контур показва улицата с най-силен устойчив пешеходен поток в радиус от 500 м според модела. Лилавото показва оценка за София 90+. „Местен поток“ откроява в червено и оживените места в кварталите.',
    ],
  },
  Destinations: {
    title: ['Destination footprints', 'Обекти и очертания'],
    icon: 'local_mall',
    file: 'destinations',
    source: share,
    url: osm,
    zoom: 11,
    review: '2027-01-26',
    note: [
      'Retail, education and hospitals. A point and a footprint may refer to the same place.',
      'Магазини, учебни заведения и болници. Точката и площта може да са един обект.',
    ],
  },
  Crossings: {
    title: ['Pedestrian crossings', 'Пешеходни пресичания'],
    icon: 'directions_walk',
    file: 'crossings',
    source: share,
    url: osm,
    zoom: 13,
    review: '2027-01-26',
    note: [
      'Several nodes can mark one crossing. Check access on site.',
      'Няколко точки може да означават едно пресичане. Проверете достъпа на място.',
    ],
  },
  Entrances: {
    title: ['Building entrances', 'Входове на сгради'],
    icon: 'door_front',
    file: 'entrances',
    source: share,
    url: osm,
    zoom: 14,
    review: '2027-01-26',
    note: [
      'Mapped entrances only. Public and step-free access are unconfirmed.',
      'Нанесени входове. Общественият и безстъпалният достъп не са потвърдени.',
    ],
  },
  RetailCandidates: {
    title: ['Businesses to verify', 'Бизнеси за проверка'],
    icon: 'storefront',
    file: 'candidates',
    source: 'Overture Maps · 16.12.2026',
    url: '/intelligence/credits.txt',
    zoom: 12,
    review: '2027-01-16',
    note: [
      'Check these leads before counting competitors. Records may overlap other business layers.',
      'Проверете обектите, преди да ги броите като конкуренти. Възможно е дублиране с други слоеве.',
    ],
  },
  ParkGates: {
    title: ['Park entrances · 2020', 'Входове на паркове · 2020'],
    icon: 'nature_people',
    file: 'park-gates',
    source: 'Общинско предприятие Софияплан · 70 / 235 · 14.09.2020',
    url: 'https://api.sofiaplan.bg/datasets/70',
    zoom: 12,
    review: '2027-03-30',
    note: [
      'Historic entry points. Colour shows distance to a mapped park boundary. Check current access on site.',
      'Исторически входове. Цветът показва разстоянието до границата на нанесен парк. Проверете достъпа на място.',
    ],
  },
  HeritageAreas: {
    title: ['Heritage zones · 2009', 'Зони на наследство · 2009'],
    icon: 'account_balance',
    file: 'heritage-zones',
    source: 'Общинско предприятие Софияплан · 582 · 25.03.2009',
    url: 'https://api.sofiaplan.bg/datasets/582',
    zoom: 10,
    review: '2027-03-30',
    note: [
      'Historical cultural areas. Consult the current plans for restrictions and permits.',
      'Исторически културни територии. Проверете ограниченията и разрешенията по действащите планове.',
    ],
  },
  CollisionHistory: {
    title: ['Road collisions · 2024–25', 'Пътни произшествия · 2024–25'],
    icon: 'car_crash',
    file: 'collisions',
    source: 'МВР · 2024–2025 · opendata.yurukov.net',
    url: 'https://opendata.yurukov.net/mvr/data/',
    zoom: 10,
    review: '2027-03-30',
    note: [
      'Mapped reports per 100 m cell. Incomplete locations and no traffic volumes. Blank areas have no mapped match.',
      'Нанесени ПТП в клетка 100 м. Непълни координати, без данни за трафика. Празните зони са без нанесено съвпадение.',
    ],
  },
  Residents100m: {
    title: ['Modelled residents · 100 m', 'Модел на населението · 100 м'],
    icon: 'groups',
    file: 'population',
    source: 'Eurostat 2021 · WorldPop R2025A · CC BY 4.0',
    url: '/intelligence/grids.json',
    zoom: 9,
    review: '2027-03-30',
    note: [
      '2021 census totals allocated using WorldPop weights. Estimates per 100 m cell.',
      'Данните от преброяване 2021 са разпределени с тегла от WorldPop. Оценки за клетки от 100 м.',
    ],
  },
  PrimarySchools: {
    title: ['Primary school distance', 'Разстояние до начално училище'],
    icon: 'school',
    file: 'schools',
    source: 'Eurostat GISCO · 2023',
    url: eu,
    zoom: 9,
    review: '2027-03-30',
    note: [
      'Walk and cycle network · 2019 Bulgarian register. Historical benchmark.',
      'Пеша и с велосипед · български регистър от 2019 г. Исторически ориентир.',
    ],
  },
  HealthAccess: {
    title: ['Drive time to healthcare', 'С кола до лечебно заведение'],
    icon: 'emergency',
    file: 'healthcare',
    source: 'Eurostat GISCO · 2023',
    url: eu,
    zoom: 9,
    review: '2027-03-30',
    note: [
      'Modelled drive to a main healthcare service. Bulgarian inputs from 2022.',
      'Моделирано пътуване с кола до основно лечебно заведение. Български данни от 2022 г.',
    ],
  },
  EVAccess: {
    title: ['EV charging distance', 'Разстояние до зарядна станция'],
    icon: 'ev_station',
    file: 'charging',
    source: 'Eurostat GISCO · 2025',
    url: eu,
    zoom: 9,
    review: '2027-03-30',
    note: [
      'Road distance to charging points. Availability is unknown.',
      'Разстояние по пътя до зарядни точки. Няма информация за свободни места.',
    ],
  },
  TreeCover: {
    title: ['Tree cover', 'Дървесна покривка'],
    icon: 'forest',
    file: 'canopy',
    source: 'ESA WorldCover · 2021 · CC BY 4.0',
    url: '/intelligence/environment.json',
    zoom: 9,
    review: '2027-03-30',
    note: [
      'Share of land mapped as trees in a 100 m cell. Shade and park access are unknown.',
      'Дял от клетка 100 м, класифициран като дървета. Без оценка за сянка и достъп до парк.',
    ],
  },
  SurfaceHeat: {
    title: ['Summer surface heat', 'Лятна температура на повърхността'],
    icon: 'thermostat',
    file: 'heat',
    source: 'USGS Landsat 8/9 · 2024–26',
    url: '/intelligence/environment.json',
    zoom: 9,
    review: '2027-03-30',
    note: [
      'Daytime land surface difference from the urban median on clear dates. Air temperature can differ.',
      'Дневна разлика спрямо градската медиана в ясни дни. Температурата на въздуха може да е различна.',
    ],
  },
  LandUse: {
    title: ['Urban land use', 'Земеползване'],
    icon: 'domain',
    file: 'landuse',
    source: 'Copernicus Urban Atlas · 2021',
    url: '/intelligence/environment.json',
    zoom: 9,
    review: '2027-03-30',
    note: [
      'Dominant mapped use per 100 m cell. Confirm planning rights separately.',
      'Преобладаващо ползване в клетка 100 м. Проверете устройствените режими отделно.',
    ],
  },
}
export const sections: {
  title: Label
  icon: string
  keys: readonly IntelKey[]
}[] = [
  {
    title: ['Retail and destinations', 'Търговия и обекти'],
    icon: 'storefront',
    keys: [
      'StreetFootfall',
      'Destinations',
      'RetailCandidates',
      'Residents100m',
    ],
  },
  {
    title: ['Street access and services', 'Уличен достъп и услуги'],
    icon: 'directions_walk',
    keys: [
      'Crossings',
      'Entrances',
      'PrimarySchools',
      'HealthAccess',
      'EVAccess',
      'CollisionHistory',
    ],
  },
  {
    title: ['Land and environment', 'Територия и околна среда'],
    icon: 'park',
    keys: ['ParkGates', 'TreeCover', 'SurfaceHeat', 'LandUse', 'HeritageAreas'],
  },
]
export function filters(get: (name: string) => string) {
  const one = <T extends object>(
    name: string,
    options: T,
    defaultKey: keyof T,
  ): keyof T =>
    Object.hasOwn(options, get(name)) ? (get(name) as keyof T) : defaultKey
  const footfall = get('footfall')
  const minimum = get('minPlaces')
  return {
    streetBy: one('streetBy', streetMeasures, 'local'),
    minPlaces: footfallPlaces.find((n) => String(n) === minimum) ?? 0,
    footfall:
      footfallThresholds.find(({ value }) => String(value) === footfall)
        ?.value ?? 0,
    destination: one('destination', { all: true, ...kinds }, 'all'),
    geometry: one('geometry', destinationShapes, 'both'),
    business: one('business', businessGroups, 'groceries'),
    collision: one('collision', collisions, 'total'),
    average: get('access') === 'mean',
  }
}
export type IntelFilters = ReturnType<typeof filters>

export function intelligenceParams(enabled: Set<IntelKey>, o: IntelFilters) {
  return {
    streetBy:
      enabled.has('StreetFootfall') && o.streetBy !== 'local'
        ? o.streetBy
        : undefined,
    minPlaces:
      enabled.has('StreetFootfall') && o.minPlaces
        ? String(o.minPlaces)
        : undefined,
    footfall:
      enabled.has('StreetFootfall') && o.footfall
        ? String(o.footfall)
        : undefined,
    destination:
      enabled.has('Destinations') && o.destination !== 'all'
        ? o.destination
        : undefined,
    geometry:
      enabled.has('Destinations') && o.geometry !== 'both'
        ? o.geometry
        : undefined,
    business:
      enabled.has('RetailCandidates') && o.business !== 'groceries'
        ? o.business
        : undefined,
    collision:
      enabled.has('CollisionHistory') && o.collision !== 'total'
        ? o.collision
        : undefined,
    access:
      o.average && gridKeys.some((k) => isAccess(k) && enabled.has(k))
        ? 'mean'
        : undefined,
  }
}
