// Reviewed 2026-12-24. WGS84, longitude first. See docs/metro-geodata.md.
// Approximate station areas and illustrative connections only. No entrance or
// routing geometry. Street references © OpenStreetMap contributors (ODbL).
export type Position = [number, number]

const stations = {
  pancho: [23.2692, 42.734],
  sitnyakovo: [23.3521, 42.687],
  'geo-milev': [23.3629, 42.6831],
  slatina: [23.3713, 42.6809],
  cska: [23.3748, 42.6755],
  arena: [23.3708, 42.6707],
  trakiya: [23.3777, 42.6611],
  yoanna: [23.2501, 42.7222],
  dobrinova: [23.2434, 42.7259],
  manchev: [23.3153, 42.6492],
  arnaudov: [23.324, 42.6442],
  simeonovsko: [23.3346, 42.6425],
  nsa: [23.3453, 42.6464],
  unss: [23.3474, 42.6528],
  genov: [23.344, 42.637],
  fardel: [23.349, 42.6311],
  simeonovo: [23.355, 42.6248],
  decathlon: [23.366, 42.624],
} satisfies Record<string, Position>

export const points: Record<string, Position> = stations

// Join existing service at coordinates on the December GTFS shapes. In
// particular, the Shipka junction is between stations. There is no new stop
// there. At Obelya only the infill station is new.
export const corridors: Record<string, Position[]> = {
  slatina: [
    [23.343517, 42.692066],
    [23.346, 42.6922],
    [23.3478, 42.6913],
    [23.349, 42.6896],
    [23.3504, 42.6879],
    stations.sitnyakovo,
    [23.3556, 42.6855],
    stations['geo-milev'],
    stations.slatina,
    [23.3735, 42.6801],
    [23.3747, 42.6789],
    [23.3751, 42.6775],
    stations.cska,
    [23.3739, 42.6732],
    stations.arena,
    [23.3695, 42.6696],
    [23.3693, 42.6686],
    [23.3697, 42.6675],
    [23.3713, 42.666],
    stations.trakiya,
  ],
  lyulin: [[23.256783, 42.718605], stations.yoanna, stations.dobrinova],
  studentski: [
    [23.315695, 42.655361],
    stations.manchev,
    [23.3154, 42.6474],
    [23.3161, 42.6464],
    [23.3174, 42.6459],
    [23.3203, 42.6456],
    stations.arnaudov,
    [23.3298, 42.6421],
    stations.simeonovsko,
    [23.3406, 42.6431],
    [23.343, 42.6436],
    [23.3445, 42.6447],
    stations.nsa,
    [23.3466, 42.65],
    stations.unss,
  ],
  malinova: [
    stations.simeonovsko,
    stations.genov,
    stations.fardel,
    stations.simeonovo,
  ],
  'business-park': [
    [23.373108, 42.62746],
    [23.3727, 42.6259],
    [23.3711, 42.6247],
    stations.decathlon,
    stations.simeonovo,
  ],
}
