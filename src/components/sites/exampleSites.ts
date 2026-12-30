import { wording as w } from '@/composables/businessEvidence'
import { emptyField } from './field'
import { newPlan } from './plan'
import { freshSite } from './site'

// An in-memory exercise. Map coordinates are public, while all names, costs,
// observations and dates here are fictional. Never add these to the site store.
export function exampleSites() {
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
  const square = freshSite({
    name: w('Square kiosk', 'Павилион на площада'),
    point: { lat: 42.6994371, lng: 23.322012 },
    plan,
  })
  const corner = freshSite({
    name: w('Corner café', 'Ъглово кафене'),
    point: { lat: 42.69505, lng: 23.32454 },
    plan,
  })
  const lead = freshSite({
    name: w('District-only listing', 'Обява само с квартал'),
    plan,
  })
  for (const row of [square, corner]) {
    const unit = row.data
    const base = row === square
    const date = base ? '2025-12-10' : '2025-12-17'
    const example = w('Example', 'Пример')
    Object.assign(unit.location, {
      evidence: 'visit',
      source: example,
      reviewer: example,
      date,
    })
    unit.usableArea = base ? '38' : '54'
    unit.checks.Access = { required: true, status: 'pass' }
    Object.assign(unit.costs, {
      rent: base ? '1400' : '1950',
      extras: base ? '50' : '150',
      vat: 'included',
    })
    const door = unit.location.point!
    unit.field = emptyField()
    unit.field.counts.push({
      ...door,
      date,
      time: '07:45',
      minutes: 15,
      passers: base ? 31 : 47,
      direction: 'both',
      weather: 'dry',
      visibility: 'clear',
      queue: base ? 'no' : 'yes',
      event: '',
      note: example,
    })
    unit.field.approaches.push({
      ...door,
      name: w('Trapezitsa exit', 'Изход Трапезица'),
      fromLat: 42.6980936,
      fromLng: 23.3214994,
      walked: '',
      note: example,
    })
  }
  lead.data.district = 'Център'
  lead.data.costs.rent = '1300'
  lead.data.checks.Utilities.required = true
  return [square, corner, lead]
}
