import type { InjectionKey } from 'vue'

export interface LayerEntry {
  label: string
  group: string
  active: boolean
  disabled?: boolean
  toggle: () => void
}

export const layerIndex: InjectionKey<Set<LayerEntry>> = Symbol('layerIndex')
export const layerGroup: InjectionKey<() => string> = Symbol('layerGroup')
