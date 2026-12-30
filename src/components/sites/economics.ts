import { amount, newPlan, validPlan, type Plan } from './plan'
import type { SiteDocument } from './site'

type CostedSite = Pick<SiteDocument, 'costs'>

// Each demo starts with independent editable assumptions and no saved-site data.
export function coffeeExample() {
  const venue = (rent: string, extras: string): CostedSite => ({
    costs: { rent, extras, vat: 'included', upfront: '', estimate: '' },
  })
  const plan = {
    ...newPlan('coffee'),
    time: '07:45',
    budget: '1900',
    contribution: '5',
    days: '26',
    overhead: '1800',
    volume: '30',
    lift: '3',
    capacity: '4',
  }
  return {
    reference: venue('1400', '50'),
    candidate: venue('1950', '150'),
    plan,
  }
}

export function recurring(costs: SiteDocument['costs']) {
  const rent = amount(costs.rent)
  const extras = amount(costs.extras)
  return rent === null || extras === null
    ? null
    : Math.round((rent + extras) * 100) / 100
}

export type Range = { low: number; high: number }
const exact = (n: number): Range => ({ low: n, high: n })
const money = (n: number) => Math.round(n * 100) / 100
const shift = (r: Range, n: number): Range => ({
  low: money(r.low + n),
  high: money(r.high + n),
})
const span = (a: Range, b: Range): Range => ({
  low: money(a.low - b.high),
  high: money(a.high - b.low),
})
export function occupancy(site: CostedSite, plan: Plan) {
  const known = recurring(site.costs)
  if (known !== null) return exact(known)
  const rent = amount(site.costs.rent)
  const low = amount(plan.lowExtras),
    high = amount(plan.highExtras)
  if (
    rent === null ||
    site.costs.extras ||
    low === null ||
    high === null ||
    low > high
  )
    return
  return shift({ low, high }, rent)
}

// The premium is the extra monthly fixed cost. Shared overhead cancels in a
// pairwise comparison but is mandatory for whole-business break-even.
export interface Estimate {
  vatMismatch?: boolean
  invalid?: boolean
  cost?: Range
  rangeOnly?: boolean
  excess?: Range
  premium?: Range
  breakEven?: Range
  extra?: Range
  limit?: number
  offer?: Range
  savings?: Range
  sensitivity?: { factor: number; units: Range }[]
  overCapacity?: boolean
  capped?: boolean
}
export function economics(
  site: CostedSite,
  reference: CostedSite,
  plan: Plan,
): Estimate {
  if (!validPlan(plan)) return { invalid: true }
  const cost = occupancy(site, plan)
  const base = occupancy(reference, plan)
  const rangeOnly = recurring(site.costs) === null
  const vat = site.costs.vat
  const vatMismatch =
    vat !== 'unknown' &&
    reference.costs.vat !== 'unknown' &&
    vat !== reference.costs.vat
  const commonBasis = vat !== 'unknown' && !vatMismatch
  const budget = amount(plan.budget)
  const excess =
    cost && budget !== null && commonBasis ? shift(cost, -budget) : undefined
  const individual = plan.includeEstimate ? amount(site.costs.estimate) : 0
  const referenceFixed = plan.includeEstimate
    ? amount(reference.costs.estimate)
    : 0
  const comparable =
    site !== reference &&
    cost &&
    base &&
    vat !== 'unknown' &&
    vat === reference.costs.vat &&
    individual !== null &&
    referenceFixed !== null
  const premium = comparable
    ? span(shift(cost, individual), shift(base, referenceFixed))
    : undefined
  const margin = amount(plan.contribution)
  const period = plan.profile === 'gym' ? 1 : Number(plan.days)
  const daysValid =
    margin && period && !['office', 'warehouse'].includes(plan.profile)
  const common = { cost, rangeOnly, excess, premium, vatMismatch }
  if (!daysValid) return common
  const overhead = amount(plan.overhead)
  const volume = amount(plan.volume)
  const capacity = amount(plan.capacity)
  const lift = amount(plan.lift)
  const fixed =
    cost && individual !== null && overhead !== null && commonBasis
      ? shift(cost, individual + overhead)
      : undefined
  const divisor = margin * period
  const needed = (r: Range, factor = 1) => ({
    low: Math.max(0, r.low) / (divisor * factor),
    high: Math.max(0, r.high) / (divisor * factor),
  })
  const breakEven = fixed ? needed(fixed) : undefined
  const extra = premium ? needed(premium) : undefined
  const limit =
    overhead !== null && individual !== null && volume !== null
      ? money(volume * divisor - overhead - individual)
      : undefined
  const capped = lift !== null && capacity !== null && lift > capacity
  const offer =
    comparable && lift !== null
      ? shift(
          base,
          referenceFixed -
            individual +
            Math.min(lift, capacity ?? lift) * divisor,
        )
      : undefined
  const savings = offer && cost ? span(cost, offer) : undefined
  const scenarios = premium ?? fixed
  const sensitivity = scenarios
    ? [0.8, 1, 1.2].map((factor) => ({
        factor,
        units: needed(scenarios, factor),
      }))
    : []
  const overCapacity = capacity !== null && extra && extra.low > capacity
  return {
    ...common,
    breakEven,
    extra,
    limit,
    offer,
    savings,
    sensitivity,
    overCapacity,
    capped,
  }
}
