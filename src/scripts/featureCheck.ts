import {
  amenitiesOf,
  FEATURES,
  featuresOf,
  HIDDEN_AMENITIES,
  type Feature,
} from "../amenities/features.js";
import Place, { VISIBLE_PLACE_MATCH } from "../models/Place.js";

// The README names both bounds too: change them together.

/** A Feature on fewer Places than this is worth a second look. */
export const MIN_PLACES = 20;
/** So is one on a larger share of Places than this: it hardly narrows the choice. */
export const MAX_SHARE = 0.75;

/** An Amenity neither offered nor hidden: nobody has decided about it yet. */
export interface UnreviewedAmenity {
  amenity: string;
  /** Google's categories it was found in, usually one. */
  categories: string[];
  places: number;
}

export interface FeatureUsage {
  feature: Feature;
  places: number;
  /** Of the visible Places, 0 to 1. */
  share: number;
  tooFew: boolean;
  tooCommon: boolean;
}

export interface FeatureCheck {
  visiblePlaces: number;
  /** Most Places first. */
  unreviewed: UnreviewedAmenity[];
  /** Every Feature, in catalogue order. */
  features: FeatureUsage[];
  /** Offered or hidden Amenities that no visible Place has. */
  gone: string[];
}

/**
 * Compares the Feature catalogue with the visible Places. Only reads. Every
 * count is of Places: one that lists an Amenity twice counts once.
 * Run through checkFeatureCatalogue.ts.
 */
export async function checkFeatures(): Promise<FeatureCheck> {
  const visiblePlaces = await Place.find(VISIBLE_PLACE_MATCH, {
    "properties.additionalInfo": 1,
  }).lean();

  const found = new Map<string, { categories: Set<string>; places: number }>();
  const featurePlaces = new Map<string, number>();
  for (const { properties } of visiblePlaces) {
    const amenities = amenitiesOf(properties.additionalInfo);
    for (const { category, amenity } of amenities) {
      const entry = found.get(amenity) ?? { categories: new Set(), places: 0 };
      entry.categories.add(category);
      found.set(amenity, entry);
    }
    for (const amenity of new Set(amenities.map(({ amenity }) => amenity))) {
      found.get(amenity)!.places++;
    }
    for (const { id } of featuresOf(properties.additionalInfo)) {
      featurePlaces.set(id, (featurePlaces.get(id) ?? 0) + 1);
    }
  }

  const reviewed = new Set(
    [...FEATURES, ...HIDDEN_AMENITIES].flatMap(({ amenities }) => amenities),
  );

  return {
    visiblePlaces: visiblePlaces.length,
    unreviewed: [...found]
      .filter(([amenity]) => !reviewed.has(amenity))
      .map(([amenity, { categories, places }]) => ({
        amenity,
        categories: [...categories].sort(),
        places,
      }))
      .sort(
        (a, b) => b.places - a.places || a.amenity.localeCompare(b.amenity),
      ),
    features: FEATURES.map((feature) => {
      const count = featurePlaces.get(feature.id) ?? 0;
      const share = visiblePlaces.length ? count / visiblePlaces.length : 0;
      return {
        feature,
        places: count,
        share,
        tooFew: count < MIN_PLACES,
        tooCommon: share > MAX_SHARE,
      };
    }),
    gone: [...reviewed].filter((amenity) => !found.has(amenity)),
  };
}
