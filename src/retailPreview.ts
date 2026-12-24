// Display preference only. The API independently verifies signed sessions and owns authorization.
const key = 'lonctus.retail-preview.v1'

export function previewForTab(search: string, storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>) {
  const values = new URLSearchParams(search).getAll('retailPreview')
  const explicit = values.length === 1 && values[0] === '1'
  try {
    if (!values.length) return storage.getItem(key) === '1'
    if (explicit) storage.setItem(key, '1')
    else storage.removeItem(key)
  } catch {
    // When storage is unavailable, the current page can still opt in explicitly.
  }
  return explicit
}

function initialPreview() {
  if (typeof window === 'undefined') return false
  return previewForTab(window.location.search, {
    getItem: name => window.sessionStorage.getItem(name),
    setItem: (name, value) => window.sessionStorage.setItem(name, value),
    removeItem: name => window.sessionStorage.removeItem(name),
  })
}
export const retailPreview = initialPreview()
