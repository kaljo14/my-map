import { lang, toggleLang } from '@/language'
import { computed } from 'vue'

const translations = {
  en: {
    nav: { features: 'Features', howItWorks: 'How it works', cta: 'Open overview' },
    hero: {
      badge: 'Property monitor',
      titleLine1: 'Properties for sale',
      titleLine2: 'in Sofia',
      sub: 'Compare apartments, houses and commercial properties across Sofia. See how asking prices have changed before you book a viewing.',
      ctaPrimary: 'Explore sales',
      ctaSecondary: 'How it works ↓',
      meta1: 'Address.bg',
      meta2: 'BulgarianProperties',
      meta3: 'Price history',
    },
    map: {
      area: 'Floor area',
      monthly: 'Asking rent',
      history: 'Rent history',
      unit: 'Monthly rent per m²',
    },
    showcase: {
      label: 'Map preview',
      title: 'Sale and rental listings on one map',
      sub: 'Switch between sales and rentals to compare listings across portals and see businesses nearby. Offers without a map pin have their own list.',
      alt: 'Sofia map with commercial rental filters and listings',
    },
    stats: {
      sources: 'Markets · sales and rentals',
      filters: 'Business categories',
      maps: 'Shared map',
      cityName: 'Sofia',
      cityLabel: 'City covered',
    },
    features: {
      label: 'Features',
      title: 'Compare properties on the same terms',
      sub: 'Check the floor area, price per square metre and location together.',
      items: [
        {
          icon: 'storefront',
          title: 'Property types',
          body: 'Filter by property type, including apartments, houses, shops and offices.',
        },
        {
          icon: 'tune',
          title: 'Budget and size',
          body: 'Set a maximum asking price in euros and a minimum floor area in square metres.',
        },
        {
          icon: 'square_foot',
          title: 'Price per square metre',
          body: 'Compare properties of different sizes when the listing includes a fixed price and area.',
        },
        {
          icon: 'history',
          title: 'Asking price history',
          body: 'See when the advertised price changed and by how much.',
        },
        {
          icon: 'inventory_2',
          title: 'Past listings',
          body: 'Check the last asking price on archived offers. The final contract price may differ.',
        },
        {
          icon: 'map',
          title: 'Nearby businesses',
          body: 'Check nearby grocery stores, sports facilities, car washes and barbershops. Coverage varies by area.',
        },
      ],
    },
    how: {
      label: 'How it works',
      title: 'Plan your next viewing',
      business: 'Choosing a business location? See how to compare sites',
      steps: [
        {
          title: 'Set your filters',
          body: 'Open Listings to see properties for sale. Choose a property type, then set your budget and minimum area.',
        },
        {
          title: 'Check the location',
          body: 'Select a listing to explore the surrounding streets. Check No pin for offers without a mapped location.',
        },
        {
          title: 'Review the asking price',
          body: 'Check the price history, then open the original listing to confirm the details and arrange a viewing.',
        },
      ],
    },
    quote: {
      text: 'Has the asking price changed since this property first appeared?',
      author: 'A question to ask before a viewing',
    },
    access: {
      label: 'Lonctus · Sofia',
      title: 'Start with your budget',
      sub: 'Sign in to explore properties for sale in Sofia.',
    },
    footer: {
      copy: '© 2026 · Sofia property market',
      openMap: 'Open overview →',
    },
  },
  bg: {
    nav: { features: 'Функции', howItWorks: 'Как работи', cta: 'Към прегледа' },
    hero: {
      badge: 'Имотен пазар',
      titleLine1: 'Имоти за продажба',
      titleLine2: 'в София',
      sub: 'Сравни апартаменти, къщи и бизнес имоти в София. Виж как са се променяли офертните цени, преди да уговориш оглед.',
      ctaPrimary: 'Виж продажбите',
      ctaSecondary: 'Как работи ↓',
      meta1: 'Address.bg',
      meta2: 'BulgarianProperties',
      meta3: 'История на цените',
    },
    map: {
      area: 'Площ',
      monthly: 'Месечен наем',
      history: 'История на наема',
      unit: 'Месечен наем на м²',
    },
    showcase: {
      label: 'Преглед на картата',
      title: 'Продажби и наеми на една карта',
      sub: 'Превключвай между продажби и наеми, за да сравниш обяви от различни портали и да видиш обектите наблизо. Обявите без точка на картата са в отделен списък.',
      alt: 'Карта на София с филтри и обяви за бизнес имоти под наем',
    },
    stats: {
      sources: 'Пазара · продажби и наеми',
      filters: 'Категории бизнеси',
      maps: 'Обща карта',
      cityName: 'София',
      cityLabel: 'Град',
    },
    features: {
      label: 'Функции',
      title: 'Сравни имотите по едни и същи критерии',
      sub: 'Сравни площта, цената на квадратен метър и местоположението.',
      items: [
        {
          icon: 'storefront',
          title: 'Вид имот',
          body: 'Филтрирай по вид имот, например апартамент, къща, магазин или офис.',
        },
        {
          icon: 'tune',
          title: 'Бюджет и площ',
          body: 'Задай максимална офертна цена в евро и минимална площ в квадратни метри.',
        },
        {
          icon: 'square_foot',
          title: 'Цена на квадратен метър',
          body: 'Сравни имоти с различна площ, когато в обявата са посочени точна цена и площ.',
        },
        {
          icon: 'history',
          title: 'История на офертните цени',
          body: 'Виж кога и с колко се е променила обявената цена.',
        },
        {
          icon: 'inventory_2',
          title: 'Архив на обявите',
          body: 'Провери последната обявена цена. Договорената цена може да е различна.',
        },
        {
          icon: 'map',
          title: 'Бизнеси наблизо',
          body: 'Виж хранителни магазини, спортни обекти, автомивки и бръснарници наблизо. Покритието се различава по райони.',
        },
      ],
    },
    how: {
      label: 'Как работи',
      business: 'Избираш място за бизнес? Виж как да сравниш обектите',
      title: 'Планирай следващия оглед',
      steps: [
        {
          title: 'Задай филтри',
          body: 'Отвори „Обяви“, за да видиш имотите за продажба. Избери вид имот, бюджет и минимална площ.',
        },
        {
          title: 'Разгледай района',
          body: 'Избери обява и разгледай околните улици. В „Без маркер“ ще откриеш имотите без точка на картата.',
        },
        {
          title: 'Провери офертната цена',
          body: 'Проследи промените в цената и отвори оригиналната обява, за да провериш условията и да уговориш оглед.',
        },
      ],
    },
    quote: {
      text: 'Променяла ли се е цената от първата поява на обявата?',
      author: 'Въпрос преди огледа',
    },
    access: {
      label: 'Lonctus · София',
      title: 'Започни с бюджета си',
      sub: 'Влез в профила си, за да разгледаш имоти за продажба в София.',
    },
    footer: {
      copy: '© 2026 · Имотен пазар в София',
      openMap: 'Отвори прегледа →',
    },
  },
}

export type LandingTranslations = (typeof translations)['en']

export function useLandingTranslations() {
  const t = computed(() => translations[lang.value])
  return { lang, t, toggleLang }
}
