// The workspace belongs to the URL. A normal map or monitor link always opens
// in property mode, including in a tab that previously showed a business.
export function isBusinessPath(path: string) {
  return /^\/(?:business(?:\/|$)|retail\/shops\/?$)/i.test(path)
}

export function businessPath(section: string) {
  if (section === 'watchlist') return '/business/sites'
  if (section === 'inventory') return '/business/listings'
  if (section === 'activity') return '/business/activity'
  return '/business'
}

export function legacyBusinessPath(path: string, preview: unknown) {
  if (preview !== '1') return
  if (path === '/map') return '/business'
  if (path === '/monitor' || path.startsWith('/monitor/'))
    return businessPath(path.split('/')[2] || '')
}

// A full navigation across workspaces also resets the map's Pinia store,
// pending requests, comparison pins and open offer drawers.
function initialBusinessMode() {
  if (typeof window === 'undefined') return false
  const path = window.location.pathname ?? ''
  const flags = new URLSearchParams(window.location.search).getAll('retailPreview')
  return isBusinessPath(path) || (flags.length === 1 && !!legacyBusinessPath(path, flags[0]))
}

export const businessSelector = initialBusinessMode()
