import type { Language } from '@/language'
import { corridors, points, type Position } from './locations'

// This catalogue is intentionally independent of GTFS. A reviewed opening requires
// removing the stop here and matching it to an active stop in the service snapshot.
export const reviewed = '2026-12-24'
type Label = Record<Language, string>
const label = (en: string, bg: string): Label => ({ en, bg })

function source(name: Label, published: string, url: string) {
  return { name, published, url }
}
const city = source(label('City update', 'Община'), '2026-12-23',
  'https://www.economic.bg/bg/a/view/sofija-moje-da-objavi-porychkata-za-metroto-kym-studentski-grad-prez-2027-g')
const operator = source(label('Metro operator', 'Метрополитен'), '2026-12-22',
  'https://vestnikstroitel.bg/interview/nikolai-naidenov-izp-direktor-na-metropoliten-ead-prodlzavame-razsiryavaneto-na-metroto-s-novi-traseta-i-metrostancii')
const council = source(label('Council 232', 'СОС 232'), '2025-03-27',
  'https://www.sofia.bg/documents/d/guest/resenia-232_27-03-2025')
const rename = source(label('Council 351', 'СОС 351'), '2025-05-15',
  'https://council.sofia.bg/documents/d/guest/r-351-2025')
const south = source(label('Proposed locations', 'Предложени места'), '2026-11-21',
  'https://www.economic.bg/bg/a/view/kyde-tochno-shte-bydat-novite-metrostancii-kym-simeonovskija-lift-i-okolovrystnoto')
const mobility = source(label('Mobility plan, p. 157', 'ПУГМ, стр. 157'), '2019',
  'https://sofiaplan.bg/wp-content/uploads/2022/05/SUMP-21-05-2019.pdf#page=157')
const order = source(label('Planning order', 'Заповед за ПУП'), '2026-10-26',
  'https://nag.sofia.bg/ServerFiles/DownloadDocumentFile?url=JG4mIA5KuV0%3D')

export const concepts = [
  {
    name: label('Nadezhda → Iliyantsi', 'Надежда → Илиянци'),
    note: label('A possible branch after 2035. No study or scheduled opening.',
      'Възможно отклонение след 2035 г. Няма проучване или срок за откриване.'),
    source: source(label('Stroitel, p. 17', 'Строител, стр. 17'), '2026-11-20',
      'https://vestnikstroitel.bg/wp-content/uploads/2026/11/stroitel-18-47-ss.pdf#page=17'),
  },
  {
    name: label('Cherni Vrah → Ring Road', 'Черни връх → Околовръстен път'),
    note: label('The 2019 plan shows a separate one-stop branch. Its timing remains uncertain.',
      'Планът от 2019 г. показва отделно отклонение с една станция. Срокът остава неясен.'),
    source: mobility,
  },
]

export const stages = {
  construction: label('Under construction', 'В строеж'),
  permitted: label('Permit issued', 'Разрешен строеж'),
  design: label('Design', 'Проектиране'),
  planning: label('Planning', 'Планиране'),
}

type Milestone = {
  event: 'design' | 'tender' | 'start' | 'completion' | 'opening' | 'planning'
  basis: 'target' | 'estimate' | 'horizon' | 'actual'
  year: number
  period: Label
  source: ReturnType<typeof source>
  headline?: boolean
  superseded?: boolean
}
export type Station = {
  id: string
  name?: Label
  location: Label
  hub?: string
}
export type Project = {
  id: string
  title: Label
  aliases: string[]
  junction: string
  stage: keyof typeof stages
  color: string
  note: Label
  milestones: Milestone[]
  evidence: ReturnType<typeof source>[]
  stops: Station[]
}

const hub = {
  hub: 'simeonovo',
  location: label('Simeonovo hub · IKEA / Sofia Ring Mall', 'Възел Симеоново · ИКЕА / Sofia Ring Mall'),
}
const horizon: Milestone = {
  event: 'planning', basis: 'horizon', year: 2035, period: label('By 2035', 'До 2035 г.'), source: mobility,
}

export const projects: Project[] = [
  {
    id: 'obelya', title: label('Obelya interchange', 'Възел Обеля'),
    stage: 'construction', junction: 'slivnitsa-obelya', color: '#8752ae', aliases: ['Обеля', 'Модерно предградие'],
    note: label('A new stop between Slivnitsa and Obelya will connect to regional rail. The operator allows until September.',
      'Нова спирка между Сливница и Обеля с връзка към жп гарата. Срокът на оператора е до септември.'),
    milestones: [
      { event: 'completion', basis: 'target', year: 2027, period: label('Summer 2027', 'Лято 2027'), source: city, headline: true },
      { event: 'completion', basis: 'target', year: 2027, period: label('By September 2027', 'До септември 2027'), source: operator },
    ],
    evidence: [council],
    stops: [
      { id: 'pancho', name: label('Pancho Vladigerov', 'Панчо Владигеров'), location: label('Obelya rail station', 'Жп гара Обеля') },
    ],
  },
  {
    id: 'slatina', title: label('Slatina branch', 'Отклонение Слатина'),
    stage: 'construction', junction: 'shipka', color: '#008353', aliases: ['M3', 'M6', 'М3', 'М6', 'Шипка'],
    note: label('The branch leaves M3 between Orlov Most and Teatralna. The council calls it M6. The operator still aims for late 2027.',
      'Отклонението е между Орлов мост и Театрална на М3. СОС го нарича М6. Операторът още цели края на 2027 г.'),
    milestones: [
      { event: 'completion', basis: 'target', year: 2028, period: label('Early 2028', 'Начало на 2028'), source: city, headline: true },
      { event: 'completion', basis: 'target', year: 2027, period: label('Late 2027', 'Край на 2027'), source: operator },
    ],
    evidence: [council, rename],
    stops: [
      { id: 'sitnyakovo', name: label('Sitnyakovo', 'Ситняково'), location: label('Sitnyakovo × Geo Milev', 'Ситняково × Гео Милев') },
      { id: 'geo-milev', name: label('Geo Milev', 'Гео Милев'), location: label('Nikolay Kopernik × Geo Milev', 'Николай Коперник × Гео Милев') },
      { id: 'slatina', name: label('Slatina', 'Слатина'), location: label('Slatinska × Geo Milev', 'Слатинска × Гео Милев') },
      { id: 'cska', name: label('SK CSKA', 'СК ЦСКА'), location: label('Shipchenski Prohod × Asen Yordanov', 'Шипченски проход × Асен Йорданов') },
      { id: 'arena', name: label('Arena Sofia', 'Арена София'), location: label('Arena Sofia hall', 'Зала Арена София') },
      { id: 'trakiya', name: label('Trakiya', 'Тракия'), location: label('Tsarigradsko Shose · St Anna Hospital', 'Цариградско шосе · УМБАЛ Св. Анна') },
    ],
  },
  {
    id: 'lyulin', title: label('M1 · Lyulin west', 'М1 · Люлин запад'),
    stage: 'permitted', junction: 'lyulin', color: '#ca3b32', aliases: ['Ring Road', 'Околовръстен път'],
    note: label('Work may start in spring 2027. A 36-month build would put completion around 2030, an estimate only.',
      'Очакван старт през пролетта на 2027 г. При 36 месеца строеж ориентирът е 2030 г. Няма потвърден срок.'),
    milestones: [
      { event: 'start', basis: 'target', year: 2027, period: label('Spring 2027', 'Пролет 2027'), source: city },
      { event: 'completion', basis: 'estimate', year: 2030, period: label('Around 2030', 'Около 2030'), source: operator },
    ],
    evidence: [council],
    stops: [
      { id: 'yoanna', name: label('Tsaritsa Yoanna', 'Царица Йоанна'), location: label('Tsaritsa Yoanna · block 302', 'Царица Йоанна · бл. 302') },
      { id: 'dobrinova', name: label('Dobrinova skala', 'Добринова скала'), location: label('Tsaritsa Yoanna × Dobrinova skala', 'Царица Йоанна × Добринова скала') },
    ],
  },
  {
    id: 'studentski', title: label('M2 · Studentski Grad', 'М2 · Студентски град'),
    stage: 'design', junction: 'vitosha', color: '#2469c8', aliases: ['Vitosha', 'Витоша', 'Кръстова вада', 'Krastova Vada'],
    note: label('Design is due by the end of 2026. A 2027 tender depends on funding. The 2019 mobility plan uses 2035 as a planning horizon.',
      'Идейният проект се очаква до края на 2026 г. Търгът през 2027 г. зависи от финансирането. Планът за мобилност от 2019 г. е с хоризонт до 2035 г.'),
    milestones: [
      { event: 'design', basis: 'target', year: 2026, period: label('End of 2026', 'Край на 2026'), source: city },
      { event: 'tender', basis: 'target', year: 2027, period: label('2027 if funded', '2027 при финансиране'), source: city },
      horizon,
    ],
    evidence: [south, source(label('City plan', 'План на СО'), '2026-12',
      'https://nag.sofia.bg/FileBrowser/File?path=esoft.portal%2FZAIAVLENIA+ZA+VIZI+-+RAZDEL+PUP%2F2026%2FTsqlosten+plan1%2Fobqsnitelna+zapiska_Redacted.pdf#page=3')],
    stops: [
      { id: 'manchev', location: label('Cherni Vrah × Dimitar Manchev', 'Черни връх × Димитър Манчев') },
      { id: 'arnaudov', location: label('Stefan Savov · planned Vasil Arnaudov St', 'Стефан Савов · проектна ул. Васил Арнаудов') },
      { id: 'simeonovsko', location: label('Simeonovsko Shose × Ivan Stranski', 'Симеоновско шосе × Иван Странски') },
      { id: 'nsa', location: label('Stefan Mladenov · NSA', 'Стефан Младенов · НСА') },
      { id: 'unss', location: label('Stefan Mladenov · UNWE', 'Стефан Младенов · УНСС') },
    ],
  },
  {
    id: 'malinova', title: label('M2 · Malinova Dolina', 'М2 · Малинова долина'),
    stage: 'planning', junction: 'simeonovsko', color: '#2469c8', aliases: ['Simeonovsko Shose', 'Симеоновско шосе'],
    note: label('Branches from the third proposed stop south of Vitosha to the shared Simeonovo interchange.',
      'От третата планирана спирка след Витоша към общия възел при Симеоново.'),
    milestones: [], evidence: [city, south],
    stops: [
      { id: 'genov', location: label('Eduard Genov · Mirela Freni to Nikola Stanchev', 'Едуард Генов · от Мирела Френи до Никола Станчев') },
      { id: 'fardel', location: label('Zhak Fardel · Lyuben Bozev area', 'Жак Фардел · район Любен Бозев') },
      { id: 'malinova-hub', ...hub },
    ],
  },
  {
    id: 'business-park', title: label('M1 · Business Park', 'М1 · Бизнес парк'),
    stage: 'planning', junction: 'business-park-sofia', color: '#ca3b32', aliases: ['Ring Road', 'Околовръстен път'],
    note: label('The October order authorizes planning for a connection to M2. The 2019 plan’s horizon is 2035.',
      'Заповедта от октомври разрешава изработване на план за връзка с М2. Хоризонтът на плана от 2019 г. е 2035 г.'),
    milestones: [
      { event: 'planning', basis: 'actual', year: 2026, period: label('October 2026', 'Октомври 2026'), source: order },
      horizon,
    ],
    evidence: [city, south],
    stops: [
      { id: 'decathlon', location: label('Ring Road · Decathlon', 'Околовръстен път · Декатлон') },
      { id: 'business-park-hub', ...hub },
    ],
  },
]

export function position(stop: Station) {
  return points[stop.hub ?? stop.id]
}

export function completion(project: Project) {
  return project.milestones.find(m => m.event === 'completion' && m.basis === 'target' &&
    m.headline && !m.superseded)
}

export type Period = '2027' | '2028' | 'undated' | 'all'

export function filterProjects(period: Period, query = '') {
  const term = query.trim().toLowerCase()
  return projects.filter(p => {
    const year = completion(p)?.year
    const inPeriod = period === 'all' || (period === 'undated' ? !year : year && year <= Number(period))
    if (!inPeriod || !term) return inPeriod
    const labels = p.stops.flatMap(s => [s.name, s.location])
    return [...p.aliases, ...[p.title, ...labels].flatMap(l => l ? [l.en, l.bg] : [])]
      .some(text => text.toLowerCase().includes(term))
  })
}

export function evidence(p: Project) {
  return [...new Set([...p.milestones.map(m => m.source), ...p.evidence])]
}

// A transfer has two project stop records but only one location and popup.
export function plannedSites(lang: Language, selected = projects) {
  const sites = new Map<string, {
    id: string, name: string, project: string, status: string, target: string | null, coordinates: Position
  }>()
  for (const project of selected) {
    for (const stop of project.stops) {
      const id = stop.hub ?? stop.id
      const coordinates = points[id]
      if (!coordinates) continue
      const existing = sites.get(id)
      if (existing) {
        existing.project += ' / ' + project.title[lang]
        continue
      }
      sites.set(id, {
        id, coordinates, name: (stop.name ?? stop.location)[lang], project: project.title[lang],
        status: stages[project.stage][lang], target: completion(project)?.period[lang] ?? null,
      })
    }
  }
  return [...sites.values()]
}

export function geoJSON(selected: Project[], lang: Language): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = []
  const rendered = new Set<string>()
  for (const project of selected) {
    const common = { project: project.id, color: project.color, building: project.stage === 'construction' }
    const path = corridors[project.id]
    if (path) features.push({
      type: 'Feature', properties: common, geometry: { type: 'LineString', coordinates: path },
    })
    for (const stop of project.stops) {
      const id = stop.hub ?? stop.id
      const coordinates = points[id]
      if (!coordinates || rendered.has(id)) continue
      rendered.add(id)
      const target = completion(project)?.year
      const name = (stop.name ?? stop.location)[lang]
      features.push({
        type: 'Feature', geometry: { type: 'Point', coordinates },
        properties: { ...common, id, label: target ? name + ' · ' + target : name, hub: !!stop.hub },
      })
    }
  }
  return { type: 'FeatureCollection', features }
}
