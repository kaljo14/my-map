import { shallowRef } from 'vue'
import type { Map as LibreMap } from 'maplibre-gl'

type Hit = { priority: number; label: string; open: () => void }
type State = {
  hits: Hit[]
  blocked: boolean
  timer?: ReturnType<typeof setTimeout>
}
const maps = new WeakMap<LibreMap, State>()
export const alternatives = shallowRef<Hit[]>([])

export function closeCards(map: LibreMap) {
  alternatives.value = []
  map
    .getContainer()
    .querySelectorAll<HTMLButtonElement>('.maplibregl-popup-close-button')
    .forEach((button) => button.click())
}

// Register before the layers. MapLibre dispatches independent delegated events
// and deck.gl picks on the same click. Collect candidates for one event turn.
export function setupHits(map: LibreMap, busy: () => boolean) {
  const state: State = { hits: [], blocked: false }
  maps.set(map, state)
  const clear = () => {
    clearTimeout(state.timer)
    state.timer = undefined
    state.hits = []
    alternatives.value = []
  }
  const key = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      clear()
      closeCards(map)
    }
  }
  document.addEventListener('keydown', key)
  map.on('click', () => {
    clear()
    state.blocked = busy()
  })
  map.once('remove', () => {
    clear()
    maps.delete(map)
    document.removeEventListener('keydown', key)
  })
}

export function offerHit(
  map: LibreMap,
  _event: unknown,
  priority: number,
  label: string,
  open: () => void,
) {
  const state = maps.get(map)
  if (!state) return open()
  if (state.blocked) return
  state.hits.push({ priority, label, open })
  if (state.timer !== undefined) return
  state.timer = setTimeout(() => {
    state.timer = undefined
    const hits = state.hits.splice(0).sort((a, b) => b.priority - a.priority)
    const first = hits[0]
    if (!first) return
    closeCards(map)
    first.open()
    alternatives.value = hits.slice(1)
  }, 0)
}
