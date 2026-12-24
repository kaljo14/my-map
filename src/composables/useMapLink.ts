import { computed, nextTick, ref, watch, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { Map as LibreMap } from 'maplibre-gl'
import type { useLayerStore } from '@/stores/layerStore'
import { baseLayers, isDarkMap } from '@/stores/mapConfig'
import { readMetroLines, writeMetroLines } from './metroService'
import { parseParkingPlan } from '@/data/parking/zones'
import { parseMetroPeriod } from '@/composables/useMetroPlans'
import { field, portals, readPick, writePick } from '@/api/monitorLink'

export function useMapLink(
  store: ReturnType<typeof useLayerStore>,
  open: Ref<boolean>,
  places: { config: { category: string }; visible: boolean }[],
  togglePlace: (name: string) => void,
  clustering: Ref<boolean>,
  tools: Ref<Record<string, string | undefined>>,
) {
  const route = useRoute()
  const router = useRouter()
  const q = route.query
  const get = (name: string) => field(q, name)
  const panel = ref<'listings' | 'layers' | 'tools'>('listings')
  watch(() => store.metroPlans.detail, detail => {
    if (detail?.mobile) open.value = false
  })
  watch(() => store.parking.detail, detail => {
    if (detail?.mobile) open.value = false
  })
  watch(() => store.parking.focused, () => { open.value = false })
  const layer = store.adresLocations
  const ready = ref(false)
  const regional = q.region === 'oblast'
  if (q.panel === 'layers' || q.panel === 'tools') panel.value = q.panel
  open.value = ['listings', 'layers', 'tools'].includes(get('panel')) || (regional && q.panel == null)
  clustering.value = q.cluster !== 'off'
  baseLayers.value.forEach((item) => {
    item.visible = item.name === (q.base === 'dark' ? 'Minimal Dark' : 'Minimal Light')
  })

  // Keep the accepted names explicit. URL values never select arbitrary store methods.
  const overlays: [string, () => boolean, () => void][] = [
    ['AnalysisGrid', () => store.analysisGrid.showAnalysisGrid, store.toggleAnalysisGrid],
    ['GroceryDesert', () => store.foodDesert.showGroceryDesert, store.toggleGroceryDesert],
    ['FootTraffic', () => store.footTraffic.showFootTraffic, store.toggleFootTraffic],
    ['MetroVector', () => store.metro.showMetroVector, store.toggleMetroVector],
    ['MetroPlans', () => store.metroPlans.visible, store.metroPlans.toggle],
    ['MetroStops', () => store.metroStops.showMetroStops, store.toggleMetroStops],
    ['OpportunityHeatmap', () => store.opportunityHeatmap.showOpportunityHeatmap, store.toggleOpportunityHeatmap],
    ['OsmPois', () => store.osmPois.showOsmPois, store.toggleOsmPois],
    ['ParkingZones', () => store.parking.showParkingZones, store.toggleParkingZones],
    ['HideBlueZone', () => store.parking.showParkingZones && !store.parking.showBlueZone, store.toggleBlueZone],
    ['HideGreenZone', () => store.parking.showParkingZones && !store.parking.showGreenZone, store.toggleGreenZone],
    ['ParkingPlans', () => !!store.parking.showParkingPlans, store.parking.toggleParkingPlans],
    ['PedestrianNetwork', () => store.pedestrian.showPedestrianNetwork, store.togglePedestrianNetwork],
    ['PedestrianCity', () => store.pedestrianNetwork.showPedestrianCity, store.togglePedestrianCity],
    ['PedestrianCityAlt', () => store.pedestrianNetwork.showPedestrianCityAlt, store.togglePedestrianCityAlt],
    [
      'PedestrianIntegration',
      () => store.pedestrianNetwork.showPedestrianIntegration,
      store.togglePedestrianIntegration,
    ],
    [
      'PedestrianMunicipality',
      () => store.pedestrianNetwork.showPedestrianMunicipality,
      store.togglePedestrianMunicipality,
    ],
    [
      'PedestrianMunicipalityAlt',
      () => store.pedestrianNetwork.showPedestrianMunicipalityAlt,
      store.togglePedestrianMunicipalityAlt,
    ],
    ['PedestrianSegmented', () => store.pedestrianNetwork.showPedestrianSegmented, store.togglePedestrianSegmented],
    ['PedestrianSensors', () => store.pedestrianSensors.showPedestrianSensors, store.togglePedestrianSensors],
    ['PopulationGrid', () => store.population.showPopulationGrid, store.togglePopulationGrid],
    ['BuildingDensityGe', () => store.sofiaPlan.showBuildingDensityGe, store.toggleBuildingDensityGe],
    ['BuildingFootprintGe', () => store.sofiaPlan.showBuildingFootprintGe, store.toggleBuildingFootprintGe],
    ['BusinessTurnover', () => store.sofiaPlan.showBusinessTurnover, store.toggleBusinessTurnover],
    ['CensusAddresses', () => store.sofiaPlan.showCensusAddresses, store.toggleCensusAddresses],
    ['DemographicForecast', () => store.sofiaPlan.showDemographicForecast, store.toggleDemographicForecast],
    ['DemographicForecastGe', () => store.sofiaPlan.showDemographicForecastGe, store.toggleDemographicForecastGe],
    ['DevelopmentPotential', () => store.sofiaPlan.showDevelopmentPotential, store.toggleDevelopmentPotential],
    ['FloodRiskHigh', () => store.sofiaPlan.showFloodRiskHigh, store.toggleFloodRiskHigh],
    ['FloodRiskLow', () => store.sofiaPlan.showFloodRiskLow, store.toggleFloodRiskLow],
    ['FloodRiskMedium', () => store.sofiaPlan.showFloodRiskMedium, store.toggleFloodRiskMedium],
    [
      'HealthInfrastructureConcentration',
      () => store.sofiaPlan.showHealthInfrastructureConcentration,
      store.toggleHealthInfrastructureConcentration,
    ],
    [
      'HealthServiceConcentration',
      () => store.sofiaPlan.showHealthServiceConcentration,
      store.toggleHealthServiceConcentration,
    ],
    ['Income', () => store.sofiaPlan.showIncome, store.toggleIncome],
    ['MetroCatchments', () => store.sofiaPlan.showMetroCatchments, store.toggleMetroCatchments],
    ['Neighborhoods', () => store.sofiaPlan.showNeighborhoods, store.toggleNeighborhoods],
    ['PedestrianSyntax', () => store.sofiaPlan.showPedestrianSyntax, store.togglePedestrianSyntax],
    ['PopulationPotential', () => store.sofiaPlan.showPopulationPotential, store.togglePopulationPotential],
    ['PropertyPrices', () => store.sofiaPlan.showPropertyPrices, store.togglePropertyPrices],
    ['ResidentialLoad', () => store.sofiaPlan.showResidentialLoad, store.toggleResidentialLoad],
    ['ResidentialTypologyGe', () => store.sofiaPlan.showResidentialTypologyGe, store.toggleResidentialTypologyGe],
    ['SofiaPlanPopulation', () => store.sofiaPlan.showSofiaPlanPopulation, store.toggleSofiaPlanPopulation],
    ['UrbanMorphologyGe', () => store.sofiaPlan.showUrbanMorphologyGe, store.toggleUrbanMorphologyGe],
    ['Zoning', () => store.sofiaPlan.showZoning, store.toggleZoning],
    ['ZoningParams', () => store.sofiaPlan.showZoningParams, store.toggleZoningParams],
    ['TransitStops', () => store.transitStops.showTransitStops, store.toggleTransitStops],
    ['BusLines', () => store.transport.showBusLines, store.toggleBusLines],
    ['BusLinesAlt', () => store.transport.showBusLinesAlt, store.toggleBusLinesAlt],
    ['CyclingNetwork', () => store.transport.showCyclingNetwork, store.toggleCyclingNetwork],
    ['CyclingNetworkAlt', () => store.transport.showCyclingNetworkAlt, store.toggleCyclingNetworkAlt],
    ['CyclingPlanned', () => store.transport.showCyclingPlanned, store.toggleCyclingPlanned],
    ['MetroAccess1200m', () => store.transport.showMetroAccess1200m, store.toggleMetroAccess1200m],
    ['MetroAccess800m', () => store.transport.showMetroAccess800m, store.toggleMetroAccess800m],
    ['RailwayStations', () => store.transport.showRailwayStations, store.toggleRailwayStations],
    ['TramLines', () => store.transport.showTramLines, store.toggleTramLines],
    ['TramLinesAlt', () => store.transport.showTramLinesAlt, store.toggleTramLinesAlt],
    ['TransitAccessDistrict', () => store.transport.showTransitAccessDistrict, store.toggleTransitAccessDistrict],
    ['TransitAccessGe', () => store.transport.showTransitAccessGe, store.toggleTransitAccessGe],
    ['TrolleybusLines', () => store.transport.showTrolleybusLines, store.toggleTrolleybusLines],
    [
      'UltimateFootTraffic',
      () => store.ultimateFootTraffic.showUltimateFootTraffic,
      store.toggleUltimateFootTraffic,
    ],
  ]
  const active = computed(() => overlays.filter(([, visible]) => visible()).map(([name]) => name))
  async function restoreMapLink(map: LibreMap, toolsReady: Promise<void>) {
    const requested = new Set(get('layers').split(','))
    if (requested.has('ParkingPlans')) store.parking.plan = parseParkingPlan(get('parkingPlan'))
    if (requested.has('MetroVector')) store.metro.activeMetroLines = readMetroLines(get('metroLines'))
    if (requested.has('MetroStops')) store.metroStops.activeStopLines = readMetroLines(get('metroStops'))
    if (requested.has('MetroPlans')) {
      store.metroPlans.period = parseMetroPeriod(get('metroPeriod'))
      store.metroPlans.search = get('metroQuery').slice(0, 64)
    }
    for (const [name, visible, toggle] of overlays) {
      const enabled = q.layers == null ? visible() : requested.has(name)
      if (enabled !== visible()) toggle()
    }
    for (const place of places) {
      if (get('places').split(',').includes(place.config.category)) togglePlace(place.config.category)
    }
    if (q.market !== 'off') {
      const camera = { center: map.getCenter(), zoom: map.getZoom() }
      void layer.toggleAdresLocations(map, regional || q.market === 'sale', regional)
      if (regional && q.lat && q.lng) map.jumpTo(camera)
      const amount = (name: string) => (/^\d+(\.\d+)?$/.test(get(name)) ? Number(get(name)) : '')
      Object.assign(layer.filters, {
        source: portals.includes(get('source')) ? get('source') : '',
        kind: get('type'),
        settlement: regional ? get('settlement') : '',
        district: regional ? '' : get('district'),
        maxRent: amount('max'),
        minArea: amount('min'),
      })

      // Market and filter watchers reset the previous tab and pin.
      await nextTick()
      if (store.mapInstance !== map) return
      const tab = get('tab')
      if (
        tab === 'archive' ||
        tab === 'unplaced' ||
        tab === 'changes' ||
        tab === 'map' ||
        (tab === 'inventory' && (regional || layer.filters.district))
      )
        layer.tab = tab
      else if (regional || layer.filters.district) layer.tab = 'inventory'
      layer.browsing =
        q.browse == null
          ? layer.sale ||
            !!tab ||
            !!q.pick ||
            !!q.query ||
            Object.values(layer.filters).some((value) => value !== '')
          : q.browse === 'open'
      layer.picked = readPick(get('pick'))
      layer.districtSearch = get('search')
      layer.search = get('query')
      if (['0', '1', '3', '5', '10', '15', '20'].includes(get('cut'))) layer.minimumCut = get('cut')
    }
    await toolsReady
    if (store.mapInstance === map) ready.value = true
  }

  watch(
    () => {
      if (!ready.value) return
      const f = layer.filters
      return {
        ...tools.value,
        panel: open.value ? panel.value : layer.oblast ? 'closed' : undefined,
        base: isDarkMap.value ? 'dark' : undefined,
        layers: active.value.join(',') || undefined,
        metroLines: store.metro.showMetroVector ? writeMetroLines(store.metro.activeMetroLines) : undefined,
        metroStops: store.metroStops.showMetroStops ? writeMetroLines(store.metroStops.activeStopLines) : undefined,
        parkingPlan: store.parking.showParkingPlans && store.parking.plan !== 'all' ? store.parking.plan : undefined,
        metroPeriod: store.metroPlans.visible ? store.metroPlans.period : undefined,
        metroQuery: store.metroPlans.visible && store.metroPlans.search || undefined,
        places:
          places
            .filter((p) => p.visible)
            .map((p) => p.config.category)
            .join(',') || undefined,
        cluster: clustering.value ? undefined : 'off',
        market: !layer.showAdresLocations ? 'off' : layer.sale ? 'sale' : undefined,
        region: layer.oblast && layer.showAdresLocations ? 'oblast' : undefined,
        browse:
          !layer.showAdresLocations ||
          (!layer.browsing &&
            !layer.sale &&
            layer.tab === 'map' &&
            !layer.search &&
            !Object.values(f).some((value) => value !== ''))
            ? undefined
            : layer.browsing
              ? 'open'
              : 'closed',
        tab: layer.tab === 'map' && !layer.oblast && !f.district ? undefined : layer.tab,
        source: f.source || undefined,
        type: f.kind || undefined,
        district: f.district || undefined,
        settlement: f.settlement || undefined,
        max: f.maxRent === '' ? undefined : f.maxRent,
        min: f.minArea === '' ? undefined : f.minArea,
        cut: layer.minimumCut || undefined,
        query: layer.search || undefined,
        search: layer.districtSearch || undefined,
        pick: writePick(layer.picked),
      }
    },
    (state) => {
      if (state && route.name === 'map') void router.replace({ query: { ...route.query, ...state } })
    },
    { flush: 'post' },
  )
  return { panel, restoreMapLink }
}
