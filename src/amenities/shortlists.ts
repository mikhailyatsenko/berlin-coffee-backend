/**
 * The Shortlists of a Neighborhood: the id, the order and the Amenities of
 * each. A Place makes a Shortlist when it has all of its Amenities, each one
 * through its synonyms (see synonyms.ts). A Place's shortlistIds names every
 * Shortlist whose Amenities it has, whatever its Average rating. The frontend
 * owns the titles, the anchors and the card questions.
 *
 * Amenities are canonical names, spelled as Google lists them in
 * availableAdditionalInfoTags. featureIds name the same choice in the Feature
 * catalogue (see features.ts), for the link to the map: they do not pick the
 * Places, but must find the same ones as the Amenities do. To add a Shortlist
 * (Kids, Vegan), add a row and the id to the ShortlistId enum in the schema.
 *
 * Each row is also a theme of the Collections: the same condition by Ortsteil
 * instead of Neighborhood, so a new row adds a Collection in every Ortsteil.
 */
export const SHORTLISTS = [
  {
    id: "work",
    // No Wi-Fi here: Google often leaves it out, which does not mean there is none.
    amenities: ["Good for working on laptop"],
    featureIds: ["laptopFriendly"],
  },
  {
    id: "dogFriendly",
    amenities: ["Dogs allowed"],
    featureIds: ["dogsAllowed"],
  },
  {
    id: "outdoorSeating",
    amenities: ["Outdoor seating"],
    featureIds: ["outdoorSeating"],
  },
  {
    id: "breakfastBrunch",
    amenities: ["Breakfast"],
    featureIds: ["breakfastBrunch"],
  },
] as const;

/** Places on a Shortlist's `places`; `total` counts them all. */
export const SHORTLIST_PLACES_LIMIT = 5;

/** A Place needs at least this Average rating to make a Shortlist, a Collection or nearbyPlaces. */
export const SHORTLIST_MIN_RATING = 4;
