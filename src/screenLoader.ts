import type { InjectionKey, Ref } from 'vue'

// The map route stays covered until it can show the map or the retry prompt.
export const mapSettledKey: InjectionKey<Ref<boolean>> = Symbol('mapSettled')
