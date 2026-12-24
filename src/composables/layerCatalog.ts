import { ref } from 'vue'
import type { useLayerStore } from '@/stores/layerStore'
import { askingPrices } from './askingPrices'

export const referenceEntries = [
  {
    key: 'Neighborhoods',
    en: 'Neighborhoods',
    bg: 'Квартали',
    icon: 'location_city',
    color: '#7659bb',
    review: '2027-03-24',
    source: 'SofiaPlan · 2019',
  },
  {
    key: 'Census2021',
    en: 'Residents · 1 km²',
    bg: 'Население · 1 км²',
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
    key: 'HealthFacilities',
    en: 'Health facilities',
    bg: 'Здравни обекти',
    icon: 'local_hospital',
    color: '#a33360',
    review: '2027-01-19',
    source: 'OSM · 19.12.2026',
  },
] as const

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
  'CyclingPlanned',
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

export function parseLayerLink(value: string) {
  const requested = new Set(value.split(',').filter(Boolean))
  const retired = [...requested].filter((id) => withdrawn.has(id))
  for (const id of retired) requested.delete(id)
  if (!requested.has('ParkingZones')) {
    requested.delete('HideBlueZone')
    requested.delete('HideGreenZone')
  }
  if (requested.has('AskingPrices')) requested.delete('Census2021')
  return { requested, retired }
}

export function layers(store: ReturnType<typeof useLayerStore>) {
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
    [
      'ManualRetail',
      () => store.retailListings.showRetailListings,
      store.toggleRetailListings,
    ],
    [
      'AskingPrices',
      () => askingPrices.visible,
      () => {
        askingPrices.visible = !askingPrices.visible
      },
    ],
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
