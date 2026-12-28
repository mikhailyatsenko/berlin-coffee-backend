/**
 * The Feature catalogue's own consistency, without a database: every Amenity
 * is either offered or hidden, never both, in all of its spellings.
 *
 * Run: npm test
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { FEATURE_GROUPS, HIDDEN_AMENITIES } from "../src/amenities/features.js";
import { amenitySpellings } from "../src/amenities/synonyms.js";

const features = FEATURE_GROUPS.flatMap((group) => group.features);
const offered = new Set(features.flatMap((feature) => feature.amenities));
const hidden = HIDDEN_AMENITIES.flatMap(({ amenities }) => amenities);

function repeated(names: readonly string[]) {
  return names.filter((name, index) => names.indexOf(name) !== index);
}

/** Where the catalogue puts an Amenity: its Features, "hidden", or nowhere. */
function placement(amenity: string) {
  const ids = features
    .filter((feature) => feature.amenities.includes(amenity))
    .map((feature) => feature.id);
  return hidden.includes(amenity) ? [...ids, "hidden"] : ids;
}

test("group ids and Feature ids are unique", () => {
  assert.deepEqual(repeated(FEATURE_GROUPS.map((group) => group.id)), []);
  assert.deepEqual(repeated(features.map((feature) => feature.id)), []);
});

test("no Amenity is listed twice in a Feature or among the hidden", () => {
  for (const feature of features) {
    assert.deepEqual(repeated(feature.amenities), [], feature.id);
  }
  assert.deepEqual(repeated(hidden), []);
});

test("no Amenity is both offered and hidden", () => {
  assert.deepEqual(
    hidden.filter((amenity) => offered.has(amenity)),
    [],
  );
});

test("every hidden Amenity has a reason", () => {
  for (const { reason, amenities } of HIDDEN_AMENITIES) {
    assert.notEqual(reason.trim(), "", amenities.join(", "));
  }
});

test("all spellings of an Amenity are in the same Features, or all hidden", () => {
  for (const amenity of [...offered, ...hidden]) {
    for (const spelling of amenitySpellings(amenity)) {
      assert.deepEqual(
        placement(spelling),
        placement(amenity),
        `${spelling} / ${amenity}`,
      );
    }
  }
});

/** Every name Google used on production on 2026-12-28. */
const KNOWN_AMENITIES = [
  "Accepts reservations",
  "Alcohol",
  "Appointment required",
  "Assistive hearing loop",
  "Bar on site",
  "Bar onsite",
  "Beer",
  "Breakfast",
  "Brunch",
  "Brunch reservations recommended",
  "Cash only",
  "Cash-only",
  "Casual",
  "Catering",
  "Checks",
  "Cheques",
  "Clothing",
  "Cocktails",
  "Coffee",
  "College students",
  "Cosy",
  "Counter service",
  "Cozy",
  "Credit cards",
  "Curbside pickup",
  "Debit cards",
  "Delivery",
  "Dessert",
  "Difficult to find a space",
  "Dine-in",
  "Dinner",
  "Dinner reservations recommended",
  "Dogs allowed",
  "Dogs allowed inside",
  "Dogs allowed outside",
  "Drive-through",
  "Electronics",
  "Employs displaced individuals",
  "English",
  "Family friendly",
  "Family-friendly",
  "Fireplace",
  "Food",
  "Food at bar",
  "Free multi-storey car park",
  "Free of charge street parking",
  "Free parking lot",
  "Free street parking",
  "Free Wi-Fi",
  "Gender-neutral restroom",
  "Gender-neutral toilets",
  "Glass bottles",
  "Good for kids",
  "Good for working on laptop",
  "Great beer selection",
  "Great coffee",
  "Great dessert",
  "Great produce",
  "Great tea selection",
  "Great wine list",
  "Groups",
  "Halal food",
  "Happy hour drinks",
  "Happy hour food",
  "Happy-hour drinks",
  "Happy-hour food",
  "Hard liquor",
  "Has changing table(s)",
  "Healthy options",
  "High chairs",
  "Historic",
  "Identifies as women-owned",
  "In-store pick-up",
  "In-store pickup",
  "In-store shopping",
  "Kerbside pickup",
  "Kids' menu",
  "Late-night food",
  "LGBTQ+ friendly",
  "Live music",
  "Live performances",
  "Lunch",
  "Lunch reservations recommended",
  "Metal cans",
  "Needs volunteers",
  "NFC mobile payments",
  "No-contact delivery",
  "On-site parking",
  "On-site services",
  "Onsite services",
  "Organic dishes",
  "Organic products",
  "Outdoor seating",
  "Paid multi-storey car park",
  "Paid parking garage",
  "Paid parking lot",
  "Paid street parking",
  "Paid Wi-Fi",
  "Plastic bags",
  "Plastic bottles",
  "Plenty of parking",
  "Prepared foods",
  "Private dining room",
  "Quick bite",
  "Quick visit",
  "Quiet",
  "Reservations required",
  "Restroom",
  "Romantic",
  "Rooftop seating",
  "Seating",
  "Small plates",
  "Solo dining",
  "Somewhat difficult to find a space",
  "Spirits",
  "Sport",
  "Sports",
  "Table service",
  "Takeaway",
  "Takeout",
  "Toilet",
  "Tourists",
  "Transgender safe space",
  "Transgender safespace",
  "Trending",
  "Trendy",
  "University students",
  "Upscale",
  "Used goods",
  "Usually a wait",
  "Usually difficult to find a space",
  "Usually plenty of parking",
  "Usually somewhat difficult to find a space",
  "Valet parking",
  "Vegan options",
  "Vegetarian options",
  "Wheelchair accessible entrance",
  "Wheelchair accessible parking lot",
  "Wheelchair accessible restroom",
  "Wheelchair accessible seating",
  "Wheelchair-accessible car park",
  "Wheelchair-accessible entrance",
  "Wheelchair-accessible seating",
  "Wheelchair-accessible toilet",
  "Wi-Fi",
  "Wine",
];

test("every Amenity known when the catalogue was made is offered or hidden", () => {
  assert.equal(new Set(KNOWN_AMENITIES).size, 146);
  assert.deepEqual(
    KNOWN_AMENITIES.filter((amenity) => placement(amenity).length === 0),
    [],
  );
});
