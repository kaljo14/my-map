import { businessSelector } from '@/businessSelector'
import { intelligenceKeys, isShaded } from './intelligence'
import { ref } from 'vue'
import type { useLayerStore } from '@/stores/layerStore'
import { askingPrices } from './askingPrices'

export const referenceEntries = [
  {
    key: 'Population2026',
    en: 'Population 2026 · estimate',
    bg: 'Население 2026 · оценка',
    icon: 'group',
    color: '#2166ac',
    review: '2027-03-30',
    source: 'WorldPop Global2 · 2026',
  },
  {
    key: 'Census2021',
    en: 'Population 2021 · census',
    bg: 'Население 2021 · преброяване',
    icon: 'group',
    color: '#2166ac',
    review: '2027-03-24',
    source: 'Eurostat · 2021',
  },
  {
    key: 'RailwayStations',
    en: 'Railway stations',
    bg: 'ЖП гари и спирки',
    icon: 'train',
    color: '#b04b13',
    review: '2027-01-24',
    source: 'БДЖ · 24.12.2026',
  },
  {
    key: 'Cycleways',
    en: 'Mapped cycleways',
    bg: 'Велосипедни алеи',
    icon: 'pedal_bike',
    color: '#087b58',
    review: '2027-01-19',
    source: 'OSM · 19.12.2026',
  },
  {
    key: 'CyclingPlanned',
    en: 'Planned cycleways',
    bg: 'Планирани велосипедни алеи',
    icon: 'pedal_bike',
    color: '#e78308',
    review: '2027-03-30',
    source: 'SofiaPlan · 17.02.2020',
  },
  {
    key: 'HealthFacilities',
    en: 'Health facilities',
    bg: 'Здравни обекти',
    icon: 'local_hospital',
    color: '#a33360',
    review: '2027-01-19',
    source: 'OSM · 19.12.2026',
  },
] as const

export const populationLayers = ['Population2026', 'Census2021'] as const
export const worldPopSource =
  'https://hub.worldpop.org/doi/10.5258/SOTON/WP00839'
export const worldPopLicense = 'https://creativecommons.org/licenses/by/4.0/'

export function isPopulationLayer(key: string) {
  return populationLayers.some((edition) => edition === key)
}

export function reviewDue(review: string, now = Date.now()) {
  return now >= Date.parse(review + 'T00:00:00+02:00')
}

// Keep old keys explicit. A URL may request a supported layer but must never
// select arbitrary methods, restore an archived study or silently change dates.
export const withdrawn = new Set([
  'AnalysisGrid',
  'GroceryDesert',
  'FootTraffic',
  'OpportunityHeatmap',
  'PedestrianNetwork',
  'PedestrianCity',
  'PedestrianCityAlt',
  'PedestrianIntegration',
  'PedestrianMunicipality',
  'PedestrianMunicipalityAlt',
  'PedestrianSegmented',
  'PedestrianSensors',
  'PopulationGrid',
  'BuildingDensityGe',
  'BuildingFootprintGe',
  'BusinessTurnover',
  'CensusAddresses',
  'DemographicForecast',
  'DemographicForecastGe',
  'DevelopmentPotential',
  'FloodRiskHigh',
  'FloodRiskLow',
  'FloodRiskMedium',
  'HealthInfrastructureConcentration',
  'HealthServiceConcentration',
  'Income',
  'MetroCatchments',
  'Neighborhoods',
  'PedestrianSyntax',
  'PopulationPotential',
  'PropertyPrices',
  'ResidentialLoad',
  'ResidentialTypologyGe',
  'SofiaPlanPopulation',
  'UrbanMorphologyGe',
  'Zoning',
  'ZoningParams',
  'BusLines',
  'BusLinesAlt',
  'CyclingNetwork',
  'CyclingNetworkAlt',
  'MetroAccess1200m',
  'MetroAccess800m',
  'TramLines',
  'TramLinesAlt',
  'TransitAccessDistrict',
  'TransitAccessGe',
  'TrolleybusLines',
  'UltimateFootTraffic',
])
export const retiredNotice = ref<string[]>([])

export function parseLayerLink(value: string, business = businessSelector) {
  const requested = new Set(value.split(',').filter(Boolean))
  if (!business) {
    requested.delete('ManualRetail')
    for (const key of intelligenceKeys) requested.delete(key)
  }
  const retired = [...requested].filter((id) => withdrawn.has(id))
  for (const id of retired) requested.delete(id)
  if (!requested.has('ParkingZones')) {
    requested.delete('HideBlueZone')
    requested.delete('HideGreenZone')
  }
  const fills = [
    'AskingPrices',
    ...populationLayers,
    ...intelligenceKeys.filter(isShaded),
  ]
  const selected = fills.find((key) => requested.has(key))
  for (const key of fills) if (key !== selected) requested.delete(key)
  return { requested, retired }
}

export function layers(
  store: ReturnType<typeof useLayerStore>,
  business = businessSelector,
) {
  const transit = store.transitStops
  const parking = store.parking
  const reference = store.reference
  return [
    ['MetroVector', () => store.metro.showMetroVector, store.toggleMetroVector],
    ['MetroPlans', () => store.metroPlans.visible, store.metroPlans.toggle],
    [
      'MetroStops',
      () => store.metroStops.showMetroStops,
      store.toggleMetroStops,
    ],
    [
      'ParkingZones',
      () => parking.showParkingZones,
      parking.toggleParkingZones,
    ],
    [
      'HideBlueZone',
      () => parking.showParkingZones && !parking.showBlueZone,
      parking.toggleBlueZone,
    ],
    [
      'HideGreenZone',
      () => parking.showParkingZones && !parking.showGreenZone,
      parking.toggleGreenZone,
    ],
    [
      'ParkingPlans',
      () => parking.showParkingPlans,
      parking.toggleParkingPlans,
    ],
    ['TransitStops', () => transit.showTransitStops, store.toggleTransitStops],
    [
      'SurfaceLines',
      () => transit.showSurfaceLines,
      () => transit.toggleSurfaceLines(store.mapInstance),
    ],
    ['OsmPois', () => store.osmPois.showOsmPois, store.toggleOsmPois],
    ...(business
      ? [[
          'ManualRetail',
          () => store.retailListings.showRetailListings,
          store.toggleRetailListings,
        ] as const]
      : []),
    [
      'AskingPrices',
      () => askingPrices.visible,
      () => {
        askingPrices.visible = !askingPrices.visible
      },
    ],
    ...(business ? intelligenceKeys : []).map(
      (key) =>
        [
          key,
          () => store.intelligence.enabled.has(key),
          () => store.intelligence.toggle(key),
        ] as const,
    ),
    ...reference.entries.map(
      ({ key }) =>
        [
          key,
          () => reference.enabled[key],
          () => reference.toggle(key),
        ] as const,
    ),
  ] as const
}
