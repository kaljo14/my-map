import type { Language } from '@/language'
import { getToken } from '@/services/auth'

// Keep the session token in the parent app. The history renderer has an opaque origin.
export async function loadShopHistory(language: Language, signal: AbortSignal) {
  const token = await getToken()
  signal.throwIfAborted()
  if (!token) throw new Error('Sign-in required')

  const response = await fetch('/api/property-history/report?lang=' + language, {
    signal,
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    headers: { Accept: 'text/html', Authorization: 'Bearer ' + token },
  })
  // Reject both an expired session and an accidental SPA fallback during deployment.
  if (!response.ok || response.headers.get('X-Lonctus-View') !== 'shop-history-v1'
    || response.headers.get('Content-Type')?.split(';')[0] !== 'text/html') {
    throw new Error('History unavailable')
  }
  return response.text()
}
