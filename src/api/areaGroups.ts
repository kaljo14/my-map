// SofiaPlan labels checked against the city layer. Keep these out of the
// inventory key: an umbrella area must never turn into one specific child.
const groups = new Map([
  ['slozen', ['С. ГОРНИ ЛОЗЕН', 'С. ДОЛНИ ЛОЗЕН']],
  ['gorublyane', ['КВ. ГОРУБЛЯНЕ', 'ЖК. ГОРУБЛЯНЕ']],
  ['botunets', ['КВ. БОТУНЕЦ', 'ЖК. БОТУНЕЦ', 'ЖК. БОТУНЕЦ 2']],
  ['mtgardovaglava', ['М. ГЪРДОВА ГЛАВА']],
  ['mtdetskigrad', ['М. ДЕТСКИ ГРАД']],
  ['vzkinotsentara3chast', ['В.З. КИНОЦЕНТЪРА III ЧАСТ']],
  ['razsadnika', ['ЖК. РАЗСАДНИКА-КОНЬОВИЦА']],
  ['triagalnika', ['ЖК. ТРИЪГЪЛНИКА-НАДЕЖДА']],
  ['zapadenpark', ['ЖК. ЗАПАДЕН ПАРК']],
  ['vrabnitsa', ['ЖК. ВРЪБНИЦА 1', 'ЖК. ВРЪБНИЦА 2']],
  ['krasnapolyana', ['ЖК. КРАСНА ПОЛЯНА 1', 'ЖК. КРАСНА ПОЛЯНА 2', 'ЖК. КРАСНА ПОЛЯНА 3']],
  ['nadezhda', [1, 2, 3, 4].map(n => 'ЖК. НАДЕЖДА ' + n)],
  ['druzhba', ['ЖК. ДРУЖБА 1', 'ЖК. ДРУЖБА 2']],
  // Whole abbreviations only. Each zone borders a different outline
  // with the same base name. Never use these to validate a portal pin.
  ['pziliyantsi', ['ПРОМИШЛЕНА ЗОНА ИЛИЯНЦИ']],
  ['pzhladilnika', ['ПРОМИШЛЕНА ЗОНА ХЛАДИЛНИКА']],
  ['zhgrzoopark', ['ЖИЛИЩНА ГРУПА - ЗООПАРК']],
])

export function reviewedOutlines(names: string[]) {
  const available = new Set(names)
  return new Map([...groups].filter(([, labels]) => labels.every(label => available.has(label))))
}
