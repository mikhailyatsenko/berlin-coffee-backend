/**
 * The Feature catalogue: what Filters offers, in display order. A Place has a
 * Feature when any of its Amenities is true.
 *
 * Amenities are listed in full, in every spelling Google uses: synonyms.ts
 * serves the `additionalInfo` argument and the Shortlists, and is not
 * consulted here. One
 * Amenity may belong to several Features.
 *
 * An Amenity in neither the catalogue nor HIDDEN_AMENITIES is not reviewed
 * yet: it is offered nowhere until someone puts it in one of the two.
 */
export interface Feature {
  id: string;
  label: string;
  amenities: readonly string[];
}

export interface FeatureGroup {
  id: string;
  label: string;
  features: readonly Feature[];
}

export const FEATURE_GROUPS: readonly FeatureGroup[] = [
  {
    id: "work",
    label: "Work",
    features: [
      {
        id: "laptopFriendly",
        label: "Good for laptops",
        amenities: ["Good for working on laptop"],
      },
      {
        id: "wifi",
        label: "Wi-Fi",
        amenities: ["Wi-Fi", "Free Wi-Fi"],
      },
      {
        id: "quiet",
        label: "Quiet",
        amenities: ["Quiet"],
      },
    ],
  },
  {
    id: "food",
    label: "Food & drinks",
    features: [
      {
        id: "breakfastBrunch",
        label: "Breakfast & brunch",
        amenities: ["Breakfast", "Brunch"],
      },
      {
        id: "lunch",
        label: "Lunch",
        amenities: ["Lunch"],
      },
      {
        id: "greatDesserts",
        label: "Great desserts",
        amenities: ["Great dessert"],
      },
      {
        id: "vegan",
        label: "Vegan options",
        amenities: ["Vegan options"],
      },
      {
        id: "vegetarian",
        label: "Vegetarian options",
        amenities: ["Vegetarian options"],
      },
      {
        id: "organic",
        label: "Organic",
        amenities: ["Organic dishes", "Organic products"],
      },
      {
        id: "alcohol",
        label: "Wine, beer & cocktails",
        amenities: [
          "Alcohol",
          "Wine",
          "Beer",
          "Cocktails",
          "Hard liquor",
          "Spirits",
          "Great wine list",
          "Great beer selection",
        ],
      },
    ],
  },
  {
    id: "company",
    label: "Who's coming",
    features: [
      {
        id: "dogsAllowed",
        label: "Dogs allowed",
        amenities: [
          "Dogs allowed",
          "Dogs allowed outside",
          "Dogs allowed inside",
        ],
      },
      {
        id: "kidFriendly",
        label: "Kid-friendly",
        amenities: [
          "Good for kids",
          "Family-friendly",
          "Family friendly",
          "High chairs",
          "Kids' menu",
          "Has changing table(s)",
        ],
      },
      {
        id: "lgbtqFriendly",
        label: "LGBTQ+ friendly",
        amenities: [
          "LGBTQ+ friendly",
          "Transgender safespace",
          "Transgender safe space",
        ],
      },
    ],
  },
  {
    id: "setting",
    label: "Setting",
    features: [
      {
        id: "outdoorSeating",
        label: "Outdoor seating",
        amenities: ["Outdoor seating"],
      },
      {
        id: "liveMusic",
        label: "Live music",
        amenities: ["Live music", "Live performances"],
      },
    ],
  },
  {
    id: "practical",
    label: "Practical",
    features: [
      {
        id: "reservations",
        label: "Takes reservations",
        amenities: ["Accepts reservations"],
      },
      {
        id: "wheelchairEntrance",
        label: "Wheelchair-accessible entrance",
        amenities: [
          "Wheelchair accessible entrance",
          "Wheelchair-accessible entrance",
        ],
      },
      {
        id: "wheelchairRestroom",
        label: "Wheelchair-accessible restroom",
        amenities: [
          "Wheelchair accessible restroom",
          "Wheelchair-accessible toilet",
        ],
      },
      {
        id: "restroom",
        label: "Restroom",
        amenities: [
          "Restroom",
          "Toilet",
          "Gender-neutral restroom",
          "Gender-neutral toilets",
          "Wheelchair accessible restroom",
          "Wheelchair-accessible toilet",
        ],
      },
    ],
  },
];

/** Every Feature, in catalogue order. */
export const FEATURES = FEATURE_GROUPS.flatMap(({ features }) => features);

const featureById = new Map(
  FEATURES.map((feature) => [feature.id, feature] as const),
);

/** The Feature with this id, undefined when the catalogue has none. */
export function findFeature(id: string): Feature | undefined {
  return featureById.get(id);
}

/**
 * A Place's Amenities as stored: Google's categories, each a list of
 * `{ [Amenity]: boolean }`. The database does not enforce the shape, so nulls
 * are possible.
 */
export type StoredAmenities = Record<
  string,
  (Record<string, boolean> | null)[] | null
>;

/**
 * The Amenities a Place has, each with Google's category: those that are
 * exactly true. One listed in several categories comes back once for each.
 */
export function amenitiesOf(
  additionalInfo: StoredAmenities | null | undefined,
): { category: string; amenity: string }[] {
  return Object.entries(additionalInfo ?? {}).flatMap(([category, items]) =>
    // flat() also takes a category that is a single object, not a list.
    [items]
      .flat()
      .flatMap((item) => Object.entries(item ?? {}))
      .filter(([, value]) => value === true)
      .map(([amenity]) => ({ category, amenity })),
  );
}

/**
 * The Features a Place has, in catalogue order. The same rule as
 * filteredPlaces(featureIds) applies in the database: any one Amenity of the
 * Feature, in any category, that is exactly true.
 */
export function featuresOf(
  additionalInfo: StoredAmenities | null | undefined,
): Feature[] {
  const present = new Set(
    amenitiesOf(additionalInfo).map(({ amenity }) => amenity),
  );
  return FEATURES.filter(({ amenities }) =>
    amenities.some((amenity) => present.has(amenity)),
  );
}

/**
 * Amenities left out of Filters on purpose, by reason. The thresholds were
 * applied by hand when the catalogue was made (2026-12-28); an Amenity that
 * crosses one later stays where it is until someone moves it. All spellings of
 * one Amenity share a reason even where one of them alone is rare or common.
 */
export const HIDDEN_AMENITIES: readonly {
  reason: string;
  amenities: readonly string[];
}[] = [
  {
    reason: "On fewer than 20 Places",
    amenities: [
      "Appointment required",
      "Assistive hearing loop",
      "Clothing",
      "Counter service",
      "Dinner reservations recommended",
      "Drive-through",
      "Electronics",
      "Employs displaced individuals",
      "English",
      "Fireplace",
      "Food",
      "Food at bar",
      "Glass bottles",
      "Great produce",
      "Halal food",
      "Happy hour drinks",
      "Happy hour food",
      "Happy-hour drinks",
      "Happy-hour food",
      "Historic",
      "Lunch reservations recommended",
      "Metal cans",
      "Needs volunteers",
      "Paid Wi-Fi",
      "Plastic bags",
      "Plastic bottles",
      "Private dining room",
      "Reservations required",
      "Rooftop seating",
      "Sport",
      "Sports",
      "Trending",
      "Upscale",
      "Used goods",
      "Usually a wait",
    ],
  },
  {
    reason: "Little help in choosing a Place",
    amenities: [
      "Bar on site",
      "Bar onsite",
      "Brunch reservations recommended",
      "Catering",
      "College students",
      "Curbside pickup",
      "Delivery",
      "Dinner",
      "Great tea selection",
      "Groups",
      "Healthy options",
      "Identifies as women-owned",
      "In-store pick-up",
      "In-store pickup",
      "In-store shopping",
      "Kerbside pickup",
      "Late-night food",
      "No-contact delivery",
      "On-site services",
      "Onsite services",
      "Prepared foods",
      "Quick bite",
      "Quick visit",
      "Romantic",
      "Seating",
      "Small plates",
      "Solo dining",
      "Table service",
      "Tourists",
      "Trendy",
      "University students",
      "Wheelchair accessible seating",
      "Wheelchair-accessible seating",
    ],
  },
  {
    reason: "Payment: nearly everywhere, or unreliable",
    amenities: [
      "Cash only",
      "Cash-only",
      "Checks",
      "Cheques",
      "NFC mobile payments",
    ],
  },
  {
    reason: "On more than 75% of Places, so it does not narrow the choice",
    amenities: [
      "Casual",
      "Coffee",
      "Cosy",
      "Cozy",
      "Credit cards",
      "Debit cards",
      "Dessert",
      "Dine-in",
      "Great coffee",
      "Takeaway",
      "Takeout",
    ],
  },
  {
    reason: "Parking",
    amenities: [
      "Difficult to find a space",
      "Free multi-storey car park",
      "Free of charge street parking",
      "Free parking lot",
      "Free street parking",
      "On-site parking",
      "Paid multi-storey car park",
      "Paid parking garage",
      "Paid parking lot",
      "Paid street parking",
      "Plenty of parking",
      "Somewhat difficult to find a space",
      "Usually difficult to find a space",
      "Usually plenty of parking",
      "Usually somewhat difficult to find a space",
      "Valet parking",
      "Wheelchair accessible parking lot",
      "Wheelchair-accessible car park",
    ],
  },
];
