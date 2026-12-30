import { useCommercialSearch } from '@/composables/useCommercialSearch'
import { useIntelligence } from '@/composables/useIntelligence'
import { useReferenceLayers } from '@/composables/useReferenceLayers'
import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useParkingZones } from '@/composables/useParkingZones'
import { useMetroLines } from '@/composables/useMetroLines'
import { useMetroPlans } from '@/composables/useMetroPlans'
import { useMetroStops } from '@/composables/useMetroStops'
import { useTransitStops } from '@/composables/useTransitStops'
import { useOsmPois } from '@/composables/useOsmPois'
import { useRetailListingsLayer } from '@/composables/useRetailListingsLayer'
import { useAdresLocationsLayer } from '@/composables/useAdresLocationsLayer'

export const useLayerStore = defineStore('layers', () => {
  const mapInstance = shallowRef<MapLibreMap | null>(null)

  function setMap(map: MapLibreMap | null) {
    mapInstance.value = map
  }

  // ── Layer composables ───────────────────────────────────────────
  const parking = useParkingZones(mapInstance)
  const metro = useMetroLines(mapInstance)
  const metroPlans = useMetroPlans(mapInstance)
  const metroStops = useMetroStops(mapInstance)
  const transitStops = useTransitStops()
  const osmPois = useOsmPois()
  const retailListings = useRetailListingsLayer()
  const adresLocations = useAdresLocationsLayer()

  // ── Convenience toggles that auto-inject mapInstance ────────────

  const commercialSearch = useCommercialSearch(
    mapInstance,
    () => adresLocations.districts.value,
  )
  const reference = useReferenceLayers(
    mapInstance,
    () => adresLocations.districts.value,
    () => adresLocations.sale.value,
    commercialSearch,
  )

  const intelligence = useIntelligence(mapInstance, reference, commercialSearch)

  // Parking
  const toggleParkingZones = parking.toggleParkingZones
  const toggleBlueZone = parking.toggleBlueZone
  const toggleGreenZone = parking.toggleGreenZone

  // Metro
  const toggleMetroVector = () => metro.toggleMetroVector()
  const toggleMetroLine = (line: string) => metro.toggleMetroLine(line)
  const toggleMetroStopsToggle = () => metroStops.toggleMetroStops()
  const toggleStopLine = (line: string) => metroStops.toggleStopLine(line)

  // Transit Stops
  const toggleTransitStopsToggle = () =>
    transitStops.toggleTransitStops(mapInstance.value)
  const toggleTransitType = (type: string) =>
    transitStops.toggleTransitType(type, mapInstance.value)

  // OSM POIs
  const toggleOsmPoisToggle = () => osmPois.toggleOsmPois(mapInstance.value)

  // Retail Listings
  const toggleRetailListings = () =>
    retailListings.toggleRetailListings(mapInstance.value)
  const refreshRetailListings = () => retailListings.refresh(mapInstance.value)

  // Adres Locations (address.bg)
  const toggleAdresLocations = (sale = false) =>
    adresLocations.toggleAdresLocations(mapInstance.value, sale)

  return {
    mapInstance,
    setMap,
    reference,
    intelligence,
    commercialSearch,
    parking,
    metro,
    metroStops,
    metroPlans,
    transitStops,
    osmPois,
    retailListings,
    adresLocations,
    toggleParkingZones,
    toggleBlueZone,
    toggleGreenZone,
    toggleMetroVector,
    toggleMetroLine,
    toggleMetroStops: toggleMetroStopsToggle,
    toggleStopLine,
    toggleTransitStops: toggleTransitStopsToggle,
    toggleTransitType,
    toggleOsmPois: toggleOsmPoisToggle,
    toggleRetailListings,
    refreshRetailListings,
    toggleAdresLocations,
  }
})
