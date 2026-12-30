// Saved as part of the private, revisioned site document. Empty strings mean
// unknown. In particular neither an absent service charge nor an absent payroll
// estimate can silently make a location look more affordable.
export const profiles = {
  coffee: ['Takeaway coffee', 'Кафе за из път'],
  bakery: ['Bakery', 'Пекарна'],
  grocery: ['Convenience store', 'Квартален магазин'],
  salon: ['Salon or barber', 'Салон или бръснарница'],
  gym: ['Gym', 'Фитнес'],
  retail: ['Other retail', 'Друг магазин'],
  office: ['Office', 'Офис'],
  warehouse: ['Warehouse', 'Склад'],
} as const
export type Profile = keyof typeof profiles
export type Plan = {
  profile: Profile
  time: string
  budget: string
  contribution: string
  days: string
  overhead: string
  volume: string
  lift: string
  capacity: string
  lowExtras: string
  highExtras: string
  includeEstimate: boolean
}

export function newPlan(profile: Profile = 'retail'): Plan {
  return {
    profile,
    time: '',
    budget: '',
    contribution: '',
    days: '',
    overhead: '',
    volume: '',
    lift: '',
    capacity: '',
    lowExtras: '',
    highExtras: '',
    includeEstimate: false,
  }
}

export function amount(value: string) {
  const clean = value.trim().replace(',', '.')
  return /^\d{1,9}(\.\d{1,2})?$/.test(clean) ? Number(clean) : null
}

// JSONB may return the same plan with a different property order.
const planKeys = Object.keys(newPlan()) as (keyof Plan)[]
export function samePlan(a: Plan, b: Plan) {
  return planKeys.every((key) => a[key] === b[key])
}

export function changeBusiness(plan: Plan, profile: Profile) {
  return {
    ...plan,
    profile,
    contribution: '',
    volume: '',
    lift: '',
    capacity: '',
    days: ['gym', 'warehouse', 'office'].includes(profile) ? '' : plan.days,
    overhead: ['warehouse', 'office'].includes(profile) ? '' : plan.overhead,
  }
}

export function validAmount(v: unknown, positive = false): v is string {
  return (
    typeof v === 'string' &&
    (v === '' || (amount(v) ?? -1) >= (positive ? 0.01 : 0))
  )
}

export function validPlan(p: Plan) {
  return (
    !!p &&
    typeof p.profile === 'string' &&
    Object.hasOwn(profiles, p.profile) &&
    typeof p.includeEstimate === 'boolean' &&
    typeof p.time === 'string' &&
    (!p.time || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(p.time)) &&
    typeof p.days === 'string' &&
    (!p.days || /^(?:[1-9]|[12]\d|3[01])$/.test(p.days)) &&
    validAmount(p.contribution, true) &&
    validAmount(p.budget, true) &&
    [p.overhead, p.capacity, p.volume, p.lift, p.lowExtras, p.highExtras].every(
      (v) => validAmount(v),
    ) &&
    (!p.lowExtras ||
      !p.highExtras ||
      amount(p.lowExtras)! <= amount(p.highExtras)!)
  )
}
