import { localDay } from '@/api/monitor'
import type { Profile } from './plan'
import type { TradingSelection } from './tradingHours'

// Keep profile and clock controls independent of the schedule parser. The
// large ruleset loads when the operator opens the hours or route detail.
const presets: Record<Profile, [string, TradingSelection['roles']]> = {
  coffee: [
    '07:45',
    {
      cafe: 'direct',
      bakery: 'substitute',
      convenience: 'substitute',
      subway: 'anchor',
    },
  ],
  bakery: [
    '07:45',
    {
      bakery: 'direct',
      cafe: 'substitute',
      supermarket: 'substitute',
      subway: 'anchor',
    },
  ],
  grocery: [
    '18:30',
    {
      convenience: 'direct',
      supermarket: 'direct',
      bakery: 'substitute',
      pharmacy: 'anchor',
    },
  ],
  salon: ['18:30', { salon: 'direct', gym: 'anchor', subway: 'anchor' }],
  gym: ['18:30', { gym: 'direct', subway: 'anchor' }],
  retail: [
    '13:00',
    { supermarket: 'anchor', clothes: 'anchor', subway: 'anchor' },
  ],
  office: ['13:00', { cafe: 'anchor', restaurant: 'anchor', subway: 'anchor' }],
  warehouse: ['09:00', { convenience: 'anchor', subway: 'anchor' }],
}
export function tradingDefaults(
  profile: Profile,
  time?: string,
): TradingSelection {
  const [start, roles] = presets[profile]
  const date = localDay(Date.now())
  return { date, time: time || start, roles: { ...roles }, overrides: {} }
}
