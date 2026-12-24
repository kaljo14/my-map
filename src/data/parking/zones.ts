import type { Language } from '@/language'

export type CurrentZone = 'blue' | 'green'
export type Zone = CurrentZone | 'yellow'
export const zoneLabels = { blue: 'Blue Zone', green: 'Green Zone', yellow: 'Yellow weekend zone' }
export const colors = { blue: '#1262d6', green: '#00844f', yellow: '#ffc928' }
export const reviewed = '2026-12-24'
export const sources = {
  operator: 'https://sofiatraffic.bg/bg/info-center/pochasovo-plateno-parkirane',
  schedule: 'https://council.sofia.bg/documents/d/guest/r-883-2025#page=24',
  court: 'https://sac.justice.bg/novini/2026/vas-ostavi-v-sila-opredelenieto-na-administrativen-sad-sofiya-grad-i-okonchateln/',
  diagram: 'https://council.sofia.bg/documents/d/guest/r-883_pr-2',
  weekend: 'https://council.sofia.bg/documents/d/guest/r-883_pr-1#page=2',
  holidays: 'https://sofiatraffic.bg/bg/info-center/zoni-praznici-2026-koledni-novogodishni',
}

export const currentRules = {
  blue: { price: 1.02, limit: 2, sms: 1302, hours: 'Mon–Sat 08:30–20:00' },
  green: { price: 0.51, limit: 4, sms: 1303, hours: 'Mon–Fri 08:30–19:30 · Sat 10:00–18:00' },
}

export const proposedRules = {
  blue: { price: 2, limit: 3, hours: 'Daily 09:00–21:00' },
  green: { price: 1, limit: 4, hours: 'Mon–Sat 09:00–21:00 except public holidays' },
  yellow: { price: 0.5, limit: 8, hours: 'Weekends and public holidays 10:00–18:00' },
}

// Decision 883, transitional §2 sets deadlines only. The court suspended the rollout.
// A deadline passing must never turn a proposal into a current charge.
export const plans = {
  blue: { zone: 'blue', deadline: '2026-01-05', en: 'Green to Blue', bg: 'От зелена в синя' },
  serdika: { zone: 'green', deadline: '2026-01-05', en: 'Serdika · Banishora', bg: 'Сердика · Банишора' },
  west: { zone: 'green', deadline: '2026-07-01', en: 'Vazrazhdane, Krasno Selo, Triaditsa', bg: 'Възраждане, Красно село, Триадица' },
  poduyane: { zone: 'green', deadline: '2026-07-01', en: 'Poduyane', bg: 'Подуяне' },
  bankya: { zone: 'yellow', deadline: '2026-07-01', en: 'Bankya · Weekends', bg: 'Банкя · Уикенд' },
  izgrev: { zone: 'green', deadline: '2026-10-01', en: 'Izgrev', bg: 'Изгрев' },
  slatina: { zone: 'green', deadline: '2026-10-01', en: 'Slatina', bg: 'Слатина' },
  studentski: { zone: 'green', deadline: '2027-01-02', en: 'Studentski', bg: 'Студентски' },
} as const
export type Plan = keyof typeof plans
export type PlanFilter = Plan | 'all'
export function parseParkingPlan(value: string): PlanFilter {
  return Object.hasOwn(plans, value) ? value as Plan : 'all'
}

export function parkingDate(iso: string, language: Language) {
  return new Intl.DateTimeFormat(language === 'bg' ? 'bg-BG' : 'en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(iso))
}

export function holidayClosure(date: Date) {
  const local = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Sofia' }).format(date)
  return (local >= '2026-12-24' && local <= '2026-12-28') || (local >= '2027-01-01' && local <= '2027-01-03')
}

export interface Area {
  id: string
  en: string
  bg: string
  center: [number, number]
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon | GeoJSON.LineString
  current?: CurrentZone
  official?: string
  subzone?: number
  plan?: Plan
}

export type ParkingFilters = { current: CurrentZone[], proposed?: PlanFilter }

export function parkingFeatures(areas: Area[], filters: ParkingFilters, language: Language): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = []
  for (const area of areas) {
    const current = area.current && filters.current.includes(area.current) ? area.current : undefined
    const plan = area.plan && (filters.proposed === 'all' || area.plan === filters.proposed) ? plans[area.plan] : undefined
    if (!current && !plan) continue
    const data = {
      id: area.id, color: colors[plan?.zone ?? current!], planned: !!plan,
      ...(current && { base: colors[current] }),
    }
    features.push({ type: 'Feature', properties: data, geometry: area.geometry })
    // The adopted diagram merges today's 31 into 9. Avoid duplicate labels
    // on adjacent polygons and on each segment of the Bankya street network.
    if ((!area.subzone && area.id !== 'y8') || (plan && area.id === 'c31')) continue
    const prefix = plan ? (language === 'bg' ? 'План · ' : 'Plan · ') : ''
    const label = prefix + (area.subzone ?? plans.bankya[language])
    const name = area.subzone ? label + '\n' + area[language] : label
    features.push({
      type: 'Feature', properties: { ...data, label, name },
      geometry: { type: 'Point', coordinates: area.center },
    })
  }
  return { type: 'FeatureCollection', features }
}
