import { ref, computed } from 'vue'

const translations = {
  en: {
    nav: { features: 'Features', howItWorks: 'How it works', cta: 'Open map' },
    hero: {
      badge: 'Commercial rentals · Sofia, Bulgaria',
      titleLine1: 'Find a space.',
      titleLine2: 'Know the rent.',
      sub: 'Compare shops, offices and restaurants for rent across Sofia. See how asking rents have changed before you book a viewing.',
      ctaPrimary: 'Open the map',
      ctaSecondary: 'How it works ↓',
      meta1: 'Address.bg',
      meta2: 'BulgarianProperties',
      meta3: 'Rent history',
    },
    map: {
      area: 'Floor area',
      monthly: 'Asking rent',
      history: 'Rent history',
      unit: 'Rent per m²',
    },
    showcase: {
      label: 'Map preview',
      title: 'Two portals, one map',
      sub: 'Explore listings from Address.bg and BulgarianProperties alongside nearby businesses. Offers without a map pin have their own list.',
      alt: 'Sofia map with commercial rental filters and listings',
    },
    stats: {
      sources: 'Listing portals',
      filters: 'Search filters',
      maps: 'Shared map',
      cityName: 'Sofia',
      cityLabel: 'City covered',
    },
    features: {
      label: 'Features',
      title: 'Compare spaces on the same terms',
      sub: 'A lower monthly rent can mean a smaller space. Check the floor area, price per square metre and location together.',
      items: [
        {
          icon: 'storefront',
          title: 'Property types',
          body: 'Narrow your search to shops, offices, restaurants or other commercial spaces.',
        },
        {
          icon: 'tune',
          title: 'Budget and size',
          body: 'Set a monthly rent limit in euros and a minimum floor area in square metres.',
        },
        {
          icon: 'square_foot',
          title: 'Rent per square metre',
          body: 'Compare spaces of different sizes when the listing includes a fixed rent and area.',
        },
        {
          icon: 'history',
          title: 'Asking rent history',
          body: 'See when a landlord raised or lowered the advertised rent and by how much.',
        },
        {
          icon: 'inventory_2',
          title: 'Past listings',
          body: 'Check the last asking rent on archived offers. The final lease price may differ.',
        },
        {
          icon: 'map',
          title: 'Nearby businesses',
          body: 'Explore the streets around a listing and see where gyms, grocers and other businesses cluster.',
        },
      ],
    },
    how: {
      label: 'How it works',
      title: 'Plan your next viewing',
      steps: [
        {
          title: 'Set your filters',
          body: 'Open Commercial rentals in Map Layers. Choose a portal and property type, then set your budget and minimum area.',
        },
        {
          title: 'Check the location',
          body: 'Select a listing to explore the surrounding streets. Check No pin for offers without a mapped location.',
        },
        {
          title: 'Review the rent',
          body: 'Check the price history, then open the original listing to confirm the details and arrange a viewing.',
        },
      ],
    },
    quote: {
      text: 'Has the rent changed since this space first appeared?',
      author: 'A question to ask before a viewing',
    },
    access: {
      label: 'Lonctus · Sofia',
      title: 'Start with your budget',
      sub: 'Sign in to explore commercial rentals in Sofia.',
    },
    footer: {
      copy: '© 2026 · Commercial rentals in Sofia',
      openMap: 'Open map →',
    },
  },
  bg: {
    nav: { features: 'Функции', howItWorks: 'Как работи', cta: 'Към картата' },
    hero: {
      badge: 'Бизнес имоти под наем · София',
      titleLine1: 'Открий имот.',
      titleLine2: 'Сравни наема.',
      sub: 'Сравни магазини, офиси и заведения под наем в София. Виж как се е променяла цената, преди да уговориш оглед.',
      ctaPrimary: 'Отвори картата',
      ctaSecondary: 'Как работи ↓',
      meta1: 'Address.bg',
      meta2: 'BulgarianProperties',
      meta3: 'История на наема',
    },
    map: {
      area: 'Площ',
      monthly: 'Месечен наем',
      history: 'История на наема',
      unit: 'Наем на м²',
    },
    showcase: {
      label: 'Преглед на картата',
      title: 'Два портала, една карта',
      sub: 'Разгледай обяви от Address.bg и BulgarianProperties заедно с бизнесите наоколо. Обявите без точка на картата са в отделен списък.',
      alt: 'Карта на София с филтри и обяви за бизнес имоти под наем',
    },
    stats: {
      sources: 'Портала за имоти',
      filters: 'Филтъра за търсене',
      maps: 'Обща карта',
      cityName: 'София',
      cityLabel: 'Град',
    },
    features: {
      label: 'Функции',
      title: 'Сравни имотите по едни и същи критерии',
      sub: 'По-ниският месечен наем може да означава по-малка площ. Сравни площта, цената на квадратен метър и местоположението.',
      items: [
        {
          icon: 'storefront',
          title: 'Вид имот',
          body: 'Избери магазини, офиси, заведения или други бизнес имоти.',
        },
        {
          icon: 'tune',
          title: 'Бюджет и площ',
          body: 'Задай максимален месечен наем в евро и минимална площ в квадратни метри.',
        },
        {
          icon: 'square_foot',
          title: 'Наем на квадратен метър',
          body: 'Сравни имоти с различна площ, когато в обявата са посочени точна цена и площ.',
        },
        {
          icon: 'history',
          title: 'История на наема',
          body: 'Виж кога и с колко се е повишил или понижил обявеният наем.',
        },
        {
          icon: 'inventory_2',
          title: 'Архив на обявите',
          body: 'Провери последния обявен наем. Договорената цена може да е различна.',
        },
        {
          icon: 'map',
          title: 'Бизнеси наблизо',
          body: 'Разгледай улиците около имота и виж къде са разположени фитнеси, хранителни магазини и други обекти.',
        },
      ],
    },
    how: {
      label: 'Как работи',
      title: 'Планирай следващия оглед',
      steps: [
        {
          title: 'Задай филтри',
          body: 'Отвори Commercial rentals от слоевете на картата. Избери портал, вид имот, бюджет и минимална площ.',
        },
        {
          title: 'Разгледай района',
          body: 'Избери обява и разгледай околните улици. В No pin ще откриеш имотите без точка на картата.',
        },
        {
          title: 'Провери наема',
          body: 'Проследи промените в цената и отвори оригиналната обява, за да провериш условията и да уговориш оглед.',
        },
      ],
    },
    quote: {
      text: 'Променял ли се е наемът от първата поява на обявата?',
      author: 'Въпрос преди огледа',
    },
    access: {
      label: 'Lonctus · София',
      title: 'Започни с бюджета си',
      sub: 'Влез в профила си, за да разгледаш бизнес имоти под наем в София.',
    },
    footer: {
      copy: '© 2026 · Бизнес имоти под наем в София',
      openMap: 'Отвори картата →',
    },
  },
}

export type LandingTranslations = (typeof translations)['en']

export function useLandingTranslations() {
  const lang = ref<'en' | 'bg'>('en')

  const t = computed(() => translations[lang.value])

  function toggleLang() {
    lang.value = lang.value === 'en' ? 'bg' : 'en'
  }

  return { lang, t, toggleLang }
}
