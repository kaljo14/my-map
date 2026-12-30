import { lang, toggleLang } from '@/language'
import { computed } from 'vue'

export interface FeatureTag {
  icon: string
  label: string
}

export interface FeatureCapability {
  icon: string
  title: string
  desc: string
}

export interface FeatureSectionData {
  icon: string
  navLabel: string
  label: string
  hue: number
  title: string
  description: string
  tags: FeatureTag[]
  capabilities: FeatureCapability[]
}

export interface FeaturesTranslations {
  nav: { home: string; cta: string }
  hero: {
    badge: string
    titleLine1: string
    titleLine2: string
    sub: string
  }
  sections: FeatureSectionData[]
  cta: {
    title: string
    sub: string
    primary: string
    secondary: string
  }
  footer: {
    copy: string
    openMap: string
  }
}

function features(locale: 'en' | 'bg'): FeaturesTranslations {
  const text = (en: string, bg: string) => locale === 'bg' ? bg : en
  const tag = (icon: string, en: string, bg: string) => ({ icon, label: text(en, bg) })
  const overview = text('Open overview', 'Отвори прегледа')
  return {
    nav: { home: text('Home', 'Начало'), cta: overview },
    hero: {
      badge: text('Map features', 'Функции на картата'),
      titleLine1: text('Compare locations', 'Сравнете локации'),
      titleLine2: text('across Sofia.', 'в София.'),
      sub: text(
        'Check asking prices, nearby businesses and transport before booking a viewing. Each layer has its own source, date and coverage.',
        'Проверете офертните цени, обектите наблизо и транспорта преди оглед. Всеки слой има собствен източник, дата и обхват.',
      ),
    },
    sections: [
      {
        icon: 'real_estate_agent',
        navLabel: text('Prices', 'Цени'),
        label: text('Property market', 'Имотен пазар'),
        hue: 25,
        title: text('Asking prices by neighborhood', 'Офертни цени по квартали'),
        description: text(
          'Compare asking prices across all property types or filter by type and VAT terms. Final contract prices may differ.',
          'Сравнете офертните цени за всички видове имоти или филтрирайте по вид и условия за ДДС. Договорените цени може да са различни.',
        ),
        tags: [
          tag('home', 'Sale', 'Продажба'),
          tag('key', 'Rent', 'Наем'),
          tag('square_foot', 'Per m²', 'На м²'),
        ],
        capabilities: [
          {
            icon: 'payments',
            title: text('Sale price or monthly rent', 'Продажна цена или месечен наем'),
            desc: text('View sale prices in €/m² or rents in €/m²/month. The map has separate filters from the listings.',
              'Вижте продажните цени в €/м² или наемите в €/м²/месец. Филтрите на този слой са отделни от тези за обявите.'),
          },
          {
            icon: 'bar_chart',
            title: text('Median and sample size', 'Медиана и брой оферти'),
            desc: text('Check how many offers support a median. Areas with too few comparable offers have no published median.',
              'Проверете на колко оферти се основава медианата. При твърде малко сравними оферти няма публикувана медиана.'),
          },
          {
            icon: 'history',
            title: text('Source dates', 'Дати на проверка'),
            desc: text('Review the portal scan times and open the offers. Listings without a pin can still contribute to neighborhood figures.',
              'Проверете кога са обходени порталите и отворете обявите. Оферти без маркер също може да участват в данните за квартала.'),
          },
        ],
      },
      {
        icon: 'storefront',
        navLabel: text('Businesses', 'Бизнеси'),
        label: text('Local directory', 'Местен указател'),
        hue: 160,
        title: text('Businesses near a site', 'Обекти в района'),
        description: text('Show places marked operational in the directory. Coverage varies and status can change after the last check.',
          'Вижте обектите, отбелязани като работещи в указателя. Покритието е различно по райони и статусът може да се е променил.'),
        tags: [
          tag('content_cut', 'Barbershops', 'Бръснарници'),
          tag('fitness_center', 'Gyms & sports', 'Фитнес и спорт'),
          tag('local_car_wash', 'Car washes', 'Автомивки'),
          tag('shopping_cart', 'Groceries', 'Храни'),
        ],
        capabilities: [
          {
            icon: 'filter_alt',
            title: text('All grocery stores or selected chains', 'Всички хранителни магазини или избрани вериги'),
            desc: text('The grocery layer starts with all recorded stores, including independents. Filter by Lidl, Kaufland, Billa, Fantastico or Minimart.',
              'По подразбиране се виждат и независимите магазини. Изберете Lidl, Kaufland, Billa, Фантастико или Minimart.'),
          },
          {
            icon: 'fitness_center',
            title: text('Sports categories', 'Спортни обекти'),
            desc: text('Filter by an explicit gym tag or inspect places with other or unspecified types.',
              'Филтрирайте по изричен етикет за фитнес или разгледайте обектите с друг или неуточнен тип.'),
          },
          {
            icon: 'info',
            title: text('Check the record', 'Проверете записа'),
            desc: text('Zoom in on a cluster and select a business to see its last observation and available contact details. Confirm opening hours before visiting.',
              'Приближете групата и изберете обект, за да видите последната проверка и наличните контакти. Потвърдете работното време преди посещение.'),
          },
        ],
      },
      {
        icon: 'directions_transit',
        navLabel: text('Transport', 'Транспорт'),
        label: text('Getting there', 'Достъп'),
        hue: 200,
        title: text('Transport and parking', 'Транспорт и паркиране'),
        description: text('Check the routes serving an address and review proposed changes separately.',
          'Проверете линиите до даден адрес и разгледайте планираните промени отделно.'),
        tags: [
          tag('train', 'Metro', 'Метро'),
          tag('directions_bus', 'Routes', 'Маршрути'),
          tag('local_parking', 'Parking', 'Паркиране'),
        ],
        capabilities: [
          {
            icon: 'subway',
            title: text('Metro stations and extensions', 'Метростанции и разширения'),
            desc: text('Select a station or filter lines M1–M4. Check the stage and target dates for planned extensions where published.',
              'Изберете станция или филтрирайте линии М1–М4. Вижте етапа и публикуваните целеви срокове за разширенията.'),
          },
          {
            icon: 'route',
            title: text('Scheduled surface transport', 'Наземен транспорт по разписание'),
            desc: text('Filter bus, tram and trolleybus stops and routes by line. Check the service date before traveling.',
              'Филтрирайте спирките и маршрутите на автобуси, трамваи и тролейбуси по линия. Проверете датата на разписанието преди пътуване.'),
          },
          {
            icon: 'train',
            title: text('Rail stations', 'ЖП гари и спирки'),
            desc: text('Select a station for historical passenger counts where available and check the BDZ timetable for your date.',
              'Изберете гара, за да видите наличните данни за годишния пътникопоток и да проверите разписанието на БДЖ.'),
          },
          {
            icon: 'local_parking',
            title: text('Paid parking zones', 'Зони за платено паркиране'),
            desc: text('Compare blue and green zones with planned changes. Read the status of each proposal and check street signs on arrival.',
              'Сравнете синята и зелената зона с планираните промени. Вижте статуса на всяко предложение и проверете знаците на място.'),
          },
        ],
      },
      {
        icon: 'group',
        navLabel: text('Area context', 'Район'),
        label: text('Reference layers', 'Справочни слоеве'),
        hue: 270,
        title: text('Residents and local amenities', 'Население и услуги'),
        description: text('Use the 2021 census to understand where people lived at the time. The grid cannot tell you how busy a street is today.',
          'Вижте къде са живели хората при преброяването през 2021 г. От тези данни не може да се определи днешният поток по улиците.'),
        tags: [
          tag('grid_on', '1 km²', '1 км²'),
          tag('people', 'Eurostat', 'Евростат'),
          tag('place', 'OpenStreetMap', 'OpenStreetMap'),
        ],
        capabilities: [
          {
            icon: 'grid_on',
            title: text('Census cells', 'Клетки на преброяването'),
            desc: text('Select a 1 km² cell for a resident count. Business selector also shows age groups.',
              'Изберете клетка от 1 км² за брой жители. В бизнес картата можете да видите и възрастовите групи.'),
          },
          {
            icon: 'place',
            title: text('Points of interest', 'Интересни места'),
            desc: text('Browse OpenStreetMap points in Sofia from 19 Dec 2026. Only mapped nodes are shown. Coverage is partial and current status can change.',
              'Разгледайте точки от OpenStreetMap за София към 19.12.2026 г. Извадката включва само точкови обекти, покритието е частично и статусът може да се е променил.'),
          },
          {
            icon: 'pedal_bike',
            title: text('Cycleways and health facilities', 'Велоалеи и здравни обекти'),
            desc: text('Compare mapped cycleways with SofiaPlan’s 2020 proposals. OpenStreetMap also shows health facilities in a separate layer.',
              'Сравнете нанесените велоалеи с предложенията на Софияплан от 2020 г. Отделен слой показва здравни обекти от OpenStreetMap.'),
          },
        ],
      },
      {
        icon: 'compare_arrows',
        navLabel: text('Compare', 'Сравнение'),
        label: text('Spatial tools', 'Инструменти на картата'),
        hue: 40,
        title: text('Compare locations', 'Сравнете локации'),
        description: text('Compare businesses recorded within 500 m of two to five places on the map.',
          'Сравнете обектите в радиус от 500 м около две до пет точки на картата.'),
        tags: [tag('push_pin', 'Pins', 'Маркери'), tag('straighten', 'Distances', 'Разстояния')],
        capabilities: [
          {
            icon: 'add_location',
            title: text('Pin candidate locations', 'Отбележете локации'),
            desc: text('Choose Location Comparison in Tools. The counts include businesses marked operational across all four categories regardless of map filters.',
              'Изберете сравнение на локации от инструментите. Броят включва отбелязаните като работещи обекти и от четирите категории независимо от филтрите на картата.'),
          },
          {
            icon: 'straighten',
            title: text('Distances and dates', 'Разстояния и дати'),
            desc: text('Expand a pin for names, straight-line distances and observation dates where available.',
              'Разгънете маркер за имена, разстояния по права линия и налични дати на проверка.'),
          },
          {
            icon: 'link',
            title: text('Revisit a comparison', 'Запазете сравнението'),
            desc: text('The map link keeps the pin coordinates. Opening it loads the records available at that time.',
              'Връзката към картата запазва координатите. При отваряне се зареждат наличните към този момент данни.'),
          },
        ],
      },
      {
        icon: 'draw',
        navLabel: text('Draw', 'Чертане'),
        label: text('Spatial tools', 'Инструменти на картата'),
        hue: 160,
        title: text('Draw your own area', 'Очертайте собствена зона'),
        description: text('Summarize businesses inside a polygon using the visible layers and selected filters.',
          'Обобщете обектите в очертаната зона според видимите слоеве и избраните филтри.'),
        tags: [tag('pentagon', 'Polygon', 'Полигон'), tag('calculate', 'Counts', 'Брой обекти')],
        capabilities: [
          {
            icon: 'gesture',
            title: text('Choose a boundary', 'Задайте граница'),
            desc: text('Select at least three points around a block or neighborhood and finish drawing.',
              'Изберете поне три точки около блок или квартал и завършете чертежа.'),
          },
          {
            icon: 'summarize',
            title: text('Count and compare', 'Сравнете резултатите'),
            desc: text('Review category counts and saved ratings. The average includes only rated records. OpenStreetMap points are separate.',
              'Прегледайте броя обекти по категории и запазените оценки. Средната стойност включва само оценени обекти. Точките от OpenStreetMap са отделно.'),
          },
        ],
      },
    ],
    cta: {
      title: text('Which locations are on your shortlist?', 'Кои места искате да сравните?'),
      sub: text('Open the overview, then expand the map to explore.', 'Отворете прегледа и разгънете картата.'),
      primary: overview,
      secondary: text('← Back to home', '← Към началото'),
    },
    footer: {
      copy: text('© 2026 · Business locations in Sofia', '© 2026 · Бизнес локации в София'),
      openMap: overview + ' →',
    },
  }
}

export function useFeaturesTranslations() {
  const t = computed(() => features(lang.value))
  return { lang, t, toggleLang }
}
