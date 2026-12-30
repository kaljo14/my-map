import { wording as w } from '@/composables/businessEvidence'
import { tr } from '@/language'
import type { Profile } from './plan'
import { recurring, type Estimate } from './economics'
import { criteria, fit, type SiteDocument } from './site'

export type { Profile } from './plan'
export { economics, occupancy, type Range, type Estimate } from './economics'
type Check = (typeof criteria)[number]
export const suggested: Record<Profile, Check[]> = {
  coffee: ['Frontage', 'Access', 'Utilities', 'Permitted use evidence'],
  bakery: [
    'Access',
    'Deliveries',
    'Ventilation',
    'Utilities',
    'Permitted use evidence',
  ],
  grocery: ['Access', 'Deliveries', 'Utilities', 'Lease constraints'],
  salon: ['Access', 'Utilities', 'Permitted use evidence'],
  gym: ['Floor', 'Access', 'Ventilation', 'Lease constraints'],
  retail: ['Frontage', 'Floor', 'Access'],
  office: ['Access', 'Parking', 'Utilities', 'Lease constraints'],
  warehouse: [
    'Depth',
    'Deliveries',
    'Access',
    'Utilities',
    'Permitted use evidence',
  ],
}

export function profileNote(profile: Profile) {
  return {
    coffee: w(
      'Check the morning approach, takeaway alternatives and queue space.',
      'Проверете сутрешния поток, другите места за кафе и мястото за опашка.',
    ),
    bakery: w(
      'Check early deliveries, extraction and the breakfast rush.',
      'Проверете ранното зареждане, вентилацията и сутрешния поток.',
    ),
    grocery: w(
      'Walk home from transit in the evening. Check loading access.',
      'Извървете пътя от спирката до дома вечер. Проверете зареждането.',
    ),
    salon: w(
      'Check spare appointments, water supply and evening access.',
      'Проверете свободните часове, водоснабдяването и достъпа вечер.',
    ),
    gym: w(
      'Check membership capacity, evening transport and building access.',
      'Проверете капацитета за членове, транспорта вечер и достъпа до сградата.',
    ),
    retail: w(
      'Compare usable floor area, street visibility and nearby shopping.',
      'Сравнете търговската площ, видимостта и съседните магазини.',
    ),
    office: w(
      'Check employee commutes, parking, lifts and building hours.',
      'Проверете пътуването до работа, паркирането, асансьорите и часовете за достъп.',
    ),
    warehouse: w(
      'Verify vehicle routes, loading space and permitted delivery times.',
      'Проверете маршрутите за камиони, товарната зона и часовете за доставки.',
    ),
  }[profile]
}
export function units(profile: Profile) {
  if (profile === 'gym')
    return w('active members / month', 'активни членове / месец')
  if (profile === 'salon') return w('bookings / day', 'часа / ден')
  return w('sales / day', 'продажби / ден')
}

export function questions(site: SiteDocument, vatMismatch = false) {
  const checks: Record<Check, string> = {
    Frontage: w(
      'What is the visible frontage width?',
      'Колко метра е лицето към улицата?',
    ),
    Depth: w(
      'What is the clear depth of the unit?',
      'Каква е чистата дълбочина на помещението?',
    ),
    Floor: w(
      'Which floor is it on and is the space on one level?',
      'На кой етаж е обектът и на едно ниво ли е?',
    ),
    Access: w(
      'What are the customer access hours and are there steps?',
      'В кои часове е достъпен обектът за клиенти и има ли стъпала?',
    ),
    Deliveries: w(
      'Where and when can goods be unloaded?',
      'Къде и кога може да се разтоварва стока?',
    ),
    Parking: w(
      'How many parking spaces are included?',
      'Колко паркоместа са включени?',
    ),
    'Permitted use evidence': w(
      'Can you send documents confirming the permitted use?',
      'Може ли да изпратите документите за предназначението на обекта?',
    ),
    Ventilation: w(
      'Is there dedicated ventilation and extraction?',
      'Има ли отделна вентилация и аспирация?',
    ),
    Utilities: w(
      'What electrical capacity and water connections are available?',
      'Каква мощност и какви ВиК връзки са налични?',
    ),
    'Lease constraints': w(
      'What are the term, deposit and early exit conditions?',
      'Какви са срокът, депозитът и условията за предсрочно прекратяване?',
    ),
  }
  const lines: string[] = []
  if (!site.location.point || site.location.evidence === 'candidate')
    lines.push(
      w(
        'Can you share a pin for the exact customer entrance and confirm the unit?',
        'Може ли да изпратите точната локация на клиентския вход и да потвърдите помещението?',
      ),
    )
  if (!site.usableArea)
    lines.push(
      w(
        'Can you send a plan showing usable floor area separately from storage?',
        'Може ли да изпратите план с полезната площ отделно от склада?',
      ),
    )
  if (
    site.sources.length &&
    site.sources.every((s) => s.kind === 'sale') &&
    !site.costs.rent
  ) {
    lines.push(
      w(
        'What are the current purchase terms and recurring charges?',
        'Какви са актуалните условия за покупка и месечните такси?',
      ),
    )
  } else if (vatMismatch) {
    lines.push(
      w(
        'Can you quote monthly rent and mandatory fees both with and without VAT?',
        'Може ли да дадете наема и задължителните такси с и без ДДС?',
      ),
    )
  } else if (recurring(site.costs) === null || site.costs.vat === 'unknown') {
    lines.push(
      w(
        'What is the monthly rent including mandatory fees, and is VAT included?',
        'Какъв е месечният наем с всички задължителни такси и включен ли е ДДС?',
      ),
    )
  }
  for (const key of criteria)
    if (site.checks[key].required && site.checks[key].status === 'unknown')
      lines.push(checks[key])
  return lines
}

export function nextStep(
  site: SiteDocument,
  result: Estimate,
  hasAlert = false,
) {
  const hard = criteria.filter(
    (c) => site.checks[c].required && site.checks[c].status === 'fail',
  )
  if (hard.length)
    return {
      action: w('Reject', 'Откажете'),
      reason: hard.map(tr).join(', '),
      tone: 'stop',
    }
  if (site.branch)
    return {
      action: w('Benchmark', 'База за сравнение'),
      reason: w('Existing branch', 'Действащ обект'),
      tone: 'neutral',
    }
  const call = (reason: string) => ({
    action: w('Call', 'Обадете се'),
    reason,
    tone: 'check',
  })
  if (!site.location.point || site.location.evidence === 'candidate')
    return call(
      w(
        'Confirm the exact customer entrance.',
        'Потвърдете точния вход за клиенти.',
      ),
    )
  if (fit(site.checks) === 'pending')
    return call(
      w(
        'Confirm the outstanding requirements.',
        'Уточнете непроверените изисквания.',
      ),
    )
  if (result.vatMismatch)
    return call(
      w(
        'Request comparable VAT terms.',
        'Поискайте сравнима оферта по отношение на ДДС.',
      ),
    )
  if (recurring(site.costs) === null || site.costs.vat === 'unknown')
    return call(
      w('Confirm monthly costs and VAT.', 'Проверете месечните разходи и ДДС.'),
    )
  if (hasAlert)
    return {
      action: w('Check access', 'Проверете достъпа'),
      reason: w(
        'A notice overlaps your dates.',
        'Има ограничение в избрания период.',
      ),
      tone: 'check',
    }
  if (result.invalid)
    return {
      action: w('Check inputs', 'Проверете данните'),
      reason: w('Review the rent test.', 'Проверете данните в Наем.'),
      tone: 'check',
    }
  if (result.overCapacity)
    return {
      action: w('Negotiate', 'Преговаряйте'),
      reason: w(
        'Required volume exceeds spare capacity.',
        'Нужният обем надхвърля свободния капацитет.',
      ),
      tone: 'stop',
    }
  if ((result.savings?.low ?? 0) > 0)
    return {
      action: w('Negotiate', 'Преговаряйте'),
      reason: w(
        'The extra volume falls short of the rent premium.',
        'Допълнителният обем не покрива разликата в наема.',
      ),
      tone: 'check',
    }
  if ((result.excess?.low ?? 0) > 0)
    return {
      action: w('Negotiate', 'Преговаряйте'),
      reason: w(
        'Rent and fees exceed your budget.',
        'Наемът и таксите надхвърлят бюджета.',
      ),
      tone: 'check',
    }
  if (
    result.limit !== undefined &&
    result.cost &&
    result.limit < result.cost.low
  )
    return {
      action: w('Negotiate', 'Преговаряйте'),
      reason: w(
        'Target volume cannot cover all fixed costs.',
        'Целевият обем не покрива постоянните разходи.',
      ),
      tone: 'check',
    }
  return {
    action: w('Visit', 'Оглед'),
    reason: w(
      'Verify access during trading hours.',
      'Проверете достъпа в работно време.',
    ),
    tone: 'go',
  }
}
