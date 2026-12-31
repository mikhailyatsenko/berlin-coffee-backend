/**
 * What a Place in a list carries besides its card: opening hours as `place`
 * gives them and shortlistIds, but no Amenities — against a throwaway mongod.
 *
 * Run: npm test
 */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { setTestEnv, useThrowawayMongod } from "./support/mongod.js";
import { callResolver } from "./support/callResolver.js";

setTestEnv();

const { default: Place } = await import("../src/models/Place.js");
const { default: Interaction } = await import("../src/models/Interaction.js");
const { cache } = await import("../src/utils/cache.js");
const { placeResolver } = await import(
  "../src/graphql/resolvers/placeResolver/placeResolver.js"
);
const { placesResolver } = await import(
  "../src/graphql/resolvers/allPlacesResolver/placesResolver.js"
);
const { filteredPlacesResolver } = await import(
  "../src/graphql/resolvers/filteredPlacesResolver/filteredPlacesResolver.js"
);
const { neighborhoodShortlistsResolver } = await import(
  "../src/graphql/resolvers/neighborhoodShortlistsResolver/neighborhoodShortlistsResolver.js"
);

useThrowawayMongod();

beforeEach(async () => {
  await Place.deleteMany({});
  await Interaction.deleteMany({});
});

/** Stored without the model's defaults, as an old import could have left it. */
async function seedPlace(name: string, properties: Record<string, unknown>) {
  const { insertedId } = await Place.collection.insertOne({
    type: "Feature",
    geometry: { type: "Point", coordinates: [13.4, 52.5] },
    properties: {
      name,
      address: "Somewhere 1, Berlin",
      neighborhood: "Mitte",
      ...properties,
    },
  });
  await Interaction.create({
    placeId: insertedId,
    guestId: crypto.randomUUID(),
    rating: 5,
  });
  const id = insertedId.toString();
  // Keep `place` off ImageKit: its image list comes from the cache.
  cache.set(`images:${id}`, [], 60_000);
  return id;
}

const allPlaces = async () =>
  (await callResolver(placesResolver, { offset: 0 })).places;
const filtered = async () =>
  (await callResolver(filteredPlacesResolver, {})).places;
const workShortlist = async () => {
  const shortlists = await callResolver(neighborhoodShortlistsResolver, {
    neighborhood: "Mitte",
  });
  return shortlists.find(({ id }) => id === "work")!.places;
};

const LAPTOP = { Planning: [{ "Good for working on laptop": true }] };

test("the three lists give a Place the hours `place` gives, [] without any", async () => {
  const openingHours = [
    { day: "Monday", hours: "8 AM to 6 PM" },
    // Google's narrow no-break space, which must reach the site as stored
    { day: "Tuesday", hours: "8:30\u202fAM to 12 PM, 1 to 6\u202fPM" },
    { day: "Wednesday", hours: "Closed" },
  ];
  const expected = {
    [await seedPlace("Known", { additionalInfo: LAPTOP, openingHours })]:
      openingHours,
    [await seedPlace("Empty", { additionalInfo: LAPTOP, openingHours: [] })]:
      [],
    [await seedPlace("Null", { additionalInfo: LAPTOP, openingHours: null })]:
      [],
    [await seedPlace("Missing", { additionalInfo: LAPTOP })]: [],
  };

  for (const [query, places] of [
    ["places", await allPlaces()],
    ["filteredPlaces", await filtered()],
    ["neighborhoodShortlists", await workShortlist()],
  ] as const) {
    assert.deepEqual(
      Object.fromEntries(
        places.map(({ id, properties }) => [id, properties.openingHours]),
      ),
      expected,
      query,
    );
  }
  for (const [placeId, hours] of Object.entries(expected)) {
    const { properties } = await callResolver(placeResolver, { placeId });
    assert.deepEqual(properties.openingHours, hours, "place");
  }
});

test("`places` and `filteredPlaces` give a Place the same shortlistIds, through any spelling", async () => {
  await seedPlace("Everything", {
    additionalInfo: {
      "Dining options": [{ Brunch: true }],
      "Service options": [{ "Outdoor seating": true }],
      Pets: [{ "Dogs allowed inside": true }],
      Planning: [{ "Good for working on laptop": true }],
    },
  });
  await seedPlace("Not true", {
    additionalInfo: {
      Pets: [{ "Dogs allowed": false }, { "Dogs allowed outside": "yes" }],
      "Dining options": [{ Breakfast: true }],
    },
  });
  await seedPlace("Holes", {
    additionalInfo: {
      Pets: null,
      Planning: [null, { "Good for working on laptop": true }],
    },
  });
  await seedPlace("Other Amenities", {
    additionalInfo: { Amenities: [{ "Wi-Fi": true }] },
  });
  await seedPlace("No Amenities", { additionalInfo: {} });
  await seedPlace("Null", { additionalInfo: null });
  await seedPlace("Missing", {});

  for (const [query, places] of [
    ["filteredPlaces", await filtered()],
    ["places", await allPlaces()],
  ] as const) {
    assert.deepEqual(
      Object.fromEntries(
        places.map(({ properties: p }) => [p.name, p.shortlistIds]),
      ),
      {
        Everything: ["work", "dogFriendly", "outdoorSeating", "breakfastBrunch"],
        "Not true": ["breakfastBrunch"],
        Holes: ["work"],
        "Other Amenities": [],
        "No Amenities": [],
        Null: [],
        Missing: [],
      },
      query,
    );
  }
});

test("the Amenities themselves don't leave the server in the three lists", async () => {
  await seedPlace("Cafe", { additionalInfo: LAPTOP });

  for (const [query, places] of [
    ["places", await allPlaces()],
    ["filteredPlaces", await filtered()],
    ["neighborhoodShortlists", await workShortlist()],
  ] as const) {
    assert.equal(places.length, 1, query);
    assert.equal("additionalInfo" in places[0].properties, false, query);
  }
});
