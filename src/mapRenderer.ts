import { setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'

// MapLibre 6 ships the worker separately. Vite gives it a hashed URL.
setWorkerUrl(workerUrl)

export { LngLat, LngLatBounds, Map, Marker, NavigationControl } from 'maplibre-gl'
