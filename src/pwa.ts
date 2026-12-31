export function isStandaloneApp() {
  // Home Screen launches on iOS can expose only navigator.standalone.
  return typeof window !== 'undefined' && (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    ('standalone' in window.navigator && window.navigator.standalone === true)
  )
}
