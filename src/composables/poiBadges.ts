import {
  mdiSilverwareForkKnife,
  mdiShopping,
  mdiSchool,
  mdiHospitalBox,
  mdiBank,
  mdiBankOutline,
  mdiTree,
  mdiMapMarker,
  mdiCoffee,
  mdiGlassCocktail,
  mdiHamburger,
  mdiBeer,
  mdiPill,
  mdiTooth,
  mdiMedicalBag,
  mdiCash,
  mdiEmail,
  mdiBookOpenPageVariant,
  mdiHumanChild,
  mdiCart,
  mdiStore,
  mdiContentCut,
  mdiHanger,
  mdiBreadSlice,
  mdiFoodSteak,
  mdiFlower,
  mdiBed,
  mdiCamera,
  mdiSlide,
  mdiDumbbell,
  mdiSoccer,
  mdiSwim,
  mdiParking,
  mdiGasStation,
  mdiWater,
  mdiHumanMaleFemale,
  mdiRecycle,
  mdiDelete,
  mdiBench,
  mdiBicycle,
  mdiInformation,
  mdiMovie,
  mdiDramaMasks,
  mdiPoliceBadge,
  mdiPaw,
  mdiChurch,
  mdiCarWash,
  mdiIceCream,
  mdiFountain,
  mdiBagSuitcase,
  mdiPalette,
  mdiShoeSneaker,
  mdiCellphone,
  mdiBookshelf,
  mdiFruitCherries,
  mdiPizza,
  mdiTicket,
  mdiMailbox,
  mdiEvStation,
  mdiTaxi,
  mdiBottleTonicPlus,
} from '@mdi/js'
import { badgeKey, type Badges } from './mapBadges'

export const categories = {
  food: { color: '#A35332', path: mdiSilverwareForkKnife },
  retail: { color: '#80517F', path: mdiShopping },
  education: { color: '#185744', path: mdiSchool },
  health: { color: '#B83F40', path: mdiHospitalBox },
  finance: { color: '#415779', path: mdiBank },
  culture: { color: '#326D84', path: mdiBankOutline },
  leisure: { color: '#49783E', path: mdiTree },
  other: { color: '#566371', path: mdiMapMarker },
}

function group(
  category: keyof typeof categories,
  paths: Record<string, string>,
): Badges {
  return Object.fromEntries(
    Object.entries(paths).map(([name, path]) => [
      name,
      { path, color: categories[category].color },
    ]),
  )
}

export const places: Badges = {
  ...group('food', {
    restaurant: mdiSilverwareForkKnife,
    cafe: mdiCoffee,
    bar: mdiGlassCocktail,
    fast_food: mdiHamburger,
    pub: mdiBeer,
    food_court: mdiPizza,
    ice_cream: mdiIceCream,
  }),
  ...group('education', {
    school: mdiSchool,
    university: mdiSchool,
    college: mdiSchool,
    library: mdiBookOpenPageVariant,
    kindergarten: mdiHumanChild,
    childcare: mdiHumanChild,
  }),
  ...group('health', {
    pharmacy: mdiPill,
    hospital: mdiHospitalBox,
    dentist: mdiTooth,
    clinic: mdiMedicalBag,
    doctors: mdiMedicalBag,
    veterinary: mdiPaw,
  }),
  ...group('finance', {
    bank: mdiBank,
    atm: mdiCash,
    post_office: mdiEmail,
    post_box: mdiMailbox,
  }),
  ...group('retail', {
    supermarket: mdiCart,
    grocery: mdiCart,
    convenience: mdiStore,
    greengrocer: mdiFruitCherries,
    deli: mdiStore,
    hairdresser: mdiContentCut,
    clothes: mdiHanger,
    bakery: mdiBreadSlice,
    butcher: mdiFoodSteak,
    florist: mdiFlower,
    shoes: mdiShoeSneaker,
    mobile_phone: mdiCellphone,
    books: mdiBookshelf,
    cosmetics: mdiBottleTonicPlus,
    mall: mdiShopping,
    kiosk: mdiStore,
  }),
  ...group('culture', {
    museum: mdiBankOutline,
    hotel: mdiBed,
    hostel: mdiBed,
    guest_house: mdiBed,
    attraction: mdiTicket,
    viewpoint: mdiCamera,
    artwork: mdiPalette,
    gallery: mdiPalette,
    information: mdiInformation,
    cinema: mdiMovie,
    theatre: mdiDramaMasks,
  }),
  ...group('leisure', {
    playground: mdiSlide,
    park: mdiTree,
    garden: mdiFlower,
    fitness_centre: mdiDumbbell,
    fitness_station: mdiDumbbell,
    sports_centre: mdiSoccer,
    pitch: mdiSoccer,
    swimming_pool: mdiSwim,
  }),
  ...group('other', {
    parking: mdiParking,
    parking_entrance: mdiParking,
    fuel: mdiGasStation,
    drinking_water: mdiWater,
    toilets: mdiHumanMaleFemale,
    recycling: mdiRecycle,
    waste_basket: mdiDelete,
    waste_disposal: mdiDelete,
    bench: mdiBench,
    bicycle_parking: mdiBicycle,
    bicycle_rental: mdiBicycle,
    police: mdiPoliceBadge,
    place_of_worship: mdiChurch,
    car_wash: mdiCarWash,
    fountain: mdiFountain,
    luggage_locker: mdiBagSuitcase,
    charging_station: mdiEvStation,
    taxi: mdiTaxi,
  }),
}

const fields = ['amenity', 'shop', 'tourism', 'leisure']
export const poiKey = fields.reduceRight(
  (fallback, field) => badgeKey(field, places, fallback),
  badgeKey('category', categories),
)

export function poiBadge(properties: Record<string, string>) {
  for (const field of fields) {
    const value = properties[field]
    if (value && Object.hasOwn(places, value)) return places[value]!
  }
  const category = properties.category
  return category && Object.hasOwn(categories, category)
    ? categories[category as keyof typeof categories]
    : categories.other
}
