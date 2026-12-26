import { key, type MarketCursor, type MarketPage } from './monitor'

export function applyMarketCursor(
  params: URLSearchParams,
  cursor?: MarketCursor | null,
) {
  if (!cursor) return
  for (const [name, value] of Object.entries(cursor)) params.set(name, value)
}

// Overlapping pages can refresh a row. Map keeps its original position.
function mergeRows<T>(
  previous: readonly T[],
  next: readonly T[],
  id: (row: T) => string,
) {
  const rows = new Map<string, T>()
  for (const row of previous) rows.set(id(row), row)
  for (const row of next) rows.set(id(row), row)
  return [...rows.values()]
}

export function mergeOffers(
  previous: MarketPage['offers'],
  next: MarketPage['offers'],
) {
  return mergeRows(previous, next, key)
}

// Callers check publication or comparison compatibility before appending.
// Only the latest page supplies cursors, counts and other metadata.
export function mergeMarketPage(
  previous: MarketPage | undefined,
  next: MarketPage,
  rows: 'offers' | 'offers-and-events',
): MarketPage {
  if (!previous) return next
  return {
    ...next,
    offers: mergeOffers(previous.offers, next.offers),
    events:
      rows === 'offers-and-events'
        ? mergeRows(previous.events, next.events, (event) => event.id)
        : next.events,
  }
}
