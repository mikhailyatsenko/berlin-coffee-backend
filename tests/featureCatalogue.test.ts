/**
 * The Feature catalogue as an API client sees it: featureGroups lists it,
 * filteredPlaces(featureIds) finds Places by it and place names a Place's own
 * Features. Queries run through a real ApolloServer against a throwaway mongod.
 *
 * Run: npm test
 */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { ApolloServer } from "@apollo/server";
import type { Context } from "../src/graphql/context.js";
import { setTestEnv, useThrowawayMongod } from "./support/mongod.js";

setTestEnv();

const { default: Place } = await import("../src/models/Place.js");
const { default: Interaction } = await import("../src/models/Interaction.js");
const { typeDefs, resolvers } = await import("../src/graphql/index.js");
const { formatError } = await import("../src/graphql/formatError.js");
const { cache } = await import("../src/utils/cache.js");

useThrowawayMongod();

const server = new ApolloServer({ typeDefs, resolvers, formatError });

beforeEach(async () => {
  await Place.deleteMany({});
  await Interaction.deleteMany({});
});

async function run(query: string, variables: Record<string, unknown> = {}) {
  const response = await server.executeOperation(
    { query, variables },
    // An anonymous caller: none of these queries reads `res`.
    { contextValue: {} as Context },
  );
  assert.equal(response.body.kind, "single");
  // graphql-js builds results on null prototypes; compare them as the client would.
  const { data, errors } = JSON.parse(
    JSON.stringify(response.body.singleResult),
  );
  assert.equal(errors, undefined);
  return data;
}

test("featureGroups lists the catalogue in display order, on an empty database", async () => {
  const { featureGroups } = await run(
    `{ featureGroups { id label features { id label } } }`,
  );

  assert.deepEqual(featureGroups, [
    {
      id: "work",
      label: "Work",
      features: [
        { id: "laptopFriendly", label: "Laptop-friendly" },
        { id: "wifi", label: "Wi-Fi" },
        { id: "quiet", label: "Quiet" },
      ],
    },
    {
      id: "food",
      label: "Food & drinks",
      features: [
        { id: "breakfastBrunch", label: "Breakfast & brunch" },
        { id: "lunch", label: "Lunch" },
        { id: "greatDesserts", label: "Great desserts" },
        { id: "vegan", label: "Vegan options" },
        { id: "vegetarian", label: "Vegetarian options" },
        { id: "organic", label: "Organic" },
        { id: "alcohol", label: "Wine, beer & cocktails" },
      ],
    },
    {
      id: "company",
      label: "Who's coming",
      features: [
        { id: "dogsAllowed", label: "Dog-friendly" },
        { id: "kidFriendly", label: "Kid-friendly" },
        { id: "lgbtqFriendly", label: "LGBTQ+ friendly" },
      ],
    },
    {
      id: "setting",
      label: "Setting",
      features: [
        { id: "outdoorSeating", label: "Outdoor seating" },
        { id: "liveMusic", label: "Live music" },
      ],
    },
    {
      id: "practical",
      label: "Practical",
      features: [
        { id: "reservations", label: "Takes reservations" },
        {
          id: "wheelchairEntrance",
          label: "Wheelchair-accessible entrance",
        },
        {
          id: "wheelchairRestroom",
          label: "Wheelchair-accessible restroom",
        },
        { id: "restroom", label: "Restroom" },
      ],
    },
  ]);
});

/** Google's shape: categories of one-key objects. */
type AdditionalInfo = Record<string, Record<string, boolean>[]>;

/** Returns the Place id. */
async function seedPlace(
  name: string,
  additionalInfo: AdditionalInfo,
  properties: Record<string, unknown> = {},
) {
  const place = await Place.create({
    geometry: { coordinates: [13.4, 52.5] },
    properties: {
      name,
      address: "Somewhere 1, Berlin",
      neighborhood: "Mitte",
      additionalInfo,
      ...properties,
    },
  });
  const placeId = place._id.toString();
  // Keep `place` off ImageKit: its image list comes from the cache.
  cache.set(`images:${placeId}`, [], 60_000);
  return placeId;
}

/** The Features `place` gives for one Place. */
async function placeFeatures(placeId: string) {
  const { place } = await run(
    `query ($placeId: ID!) {
      place(placeId: $placeId) { properties { features { id label } } }
    }`,
    { placeId },
  );
  return place.properties.features as { id: string; label: string }[] | null;
}

/** The names of the Places filteredPlaces finds, sorted. */
async function namesFor(args: Record<string, unknown>) {
  const { filteredPlaces } = await run(
    `query (
      $neighborhood: [String]
      $minRating: Float
      $additionalInfo: [String]
      $featureIds: [ID!]
    ) {
      filteredPlaces(
        neighborhood: $neighborhood
        minRating: $minRating
        additionalInfo: $additionalInfo
        featureIds: $featureIds
      ) { total places { properties { name } } }
    }`,
    args,
  );
  const names: string[] = filteredPlaces.places.map(
    (place: { properties: { name: string } }) => place.properties.name,
  );
  assert.equal(filteredPlaces.total, names.length);
  return names.sort();
}

/** The agreed catalogue, written out apart from the code. */
const AMENITIES_BY_FEATURE: Record<string, string[]> = {
  laptopFriendly: ["Good for working on laptop"],
  wifi: ["Wi-Fi", "Free Wi-Fi"],
  quiet: ["Quiet"],
  breakfastBrunch: ["Breakfast", "Brunch"],
  lunch: ["Lunch"],
  greatDesserts: ["Great dessert"],
  vegan: ["Vegan options"],
  vegetarian: ["Vegetarian options"],
  organic: ["Organic dishes", "Organic products"],
  alcohol: [
    "Alcohol",
    "Wine",
    "Beer",
    "Cocktails",
    "Hard liquor",
    "Spirits",
    "Great wine list",
    "Great beer selection",
  ],
  dogsAllowed: ["Dogs allowed", "Dogs allowed outside", "Dogs allowed inside"],
  kidFriendly: [
    "Good for kids",
    "Family-friendly",
    "Family friendly",
    "High chairs",
    "Kids' menu",
    "Has changing table(s)",
  ],
  lgbtqFriendly: [
    "LGBTQ+ friendly",
    "Transgender safespace",
    "Transgender safe space",
  ],
  outdoorSeating: ["Outdoor seating"],
  liveMusic: ["Live music", "Live performances"],
  reservations: ["Accepts reservations"],
  wheelchairEntrance: [
    "Wheelchair accessible entrance",
    "Wheelchair-accessible entrance",
  ],
  wheelchairRestroom: [
    "Wheelchair accessible restroom",
    "Wheelchair-accessible toilet",
  ],
  restroom: [
    "Restroom",
    "Toilet",
    "Gender-neutral restroom",
    "Gender-neutral toilets",
    "Wheelchair accessible restroom",
    "Wheelchair-accessible toilet",
  ],
};

test("each Feature finds the Places with any one of its Amenities and no others, and place gives them the same Features", async () => {
  const amenities = new Set(Object.values(AMENITIES_BY_FEATURE).flat());
  for (const amenity of [...amenities, "Dine-in"]) {
    const placeId = await seedPlace(amenity, {
      "Some category": [{ [amenity]: true }],
    });
    assert.deepEqual(
      (await placeFeatures(placeId))?.map(({ id }) => id),
      Object.keys(AMENITIES_BY_FEATURE).filter((featureId) =>
        AMENITIES_BY_FEATURE[featureId].includes(amenity),
      ),
      amenity,
    );
  }

  for (const [featureId, expected] of Object.entries(AMENITIES_BY_FEATURE)) {
    assert.deepEqual(
      await namesFor({ featureIds: [featureId] }),
      [...expected].sort(),
      featureId,
    );
  }
});

test("Features combine with AND, whatever category their Amenities are in", async () => {
  await seedPlace("Both", {
    Amenities: [{ Restroom: true }, { "Free Wi-Fi": true }],
    Children: [{ "High chairs": true }],
  });
  await seedPlace("Only Wifi", { Amenities: [{ "Wi-Fi": true }] });
  await seedPlace("Only Kids", { Children: [{ "Good for kids": true }] });

  assert.deepEqual(await namesFor({ featureIds: ["wifi", "kidFriendly"] }), [
    "Both",
  ]);
});

test("an accessible entrance does not promise an accessible restroom", async () => {
  await seedPlace("Entrance Only", {
    Accessibility: [
      { "Wheelchair accessible entrance": true },
      { "Wheelchair-accessible entrance": true },
    ],
  });

  assert.deepEqual(await namesFor({ featureIds: ["wheelchairRestroom"] }), []);
});

test("an Amenity that is false does not count", async () => {
  const noWifi = await seedPlace("No Wifi", {
    Amenities: [{ "Wi-Fi": false }],
  });
  const someWifi = await seedPlace("Some Wifi", {
    Amenities: [{ "Wi-Fi": false }, { "Free Wi-Fi": true }],
  });

  assert.deepEqual(await namesFor({ featureIds: ["wifi"] }), ["Some Wifi"]);
  assert.deepEqual(await placeFeatures(noWifi), []);
  assert.deepEqual(await placeFeatures(someWifi), [{ id: "wifi", label: "Wi-Fi" }]);
});

test("place lists each Feature once, in catalogue order, whatever order Google uses", async () => {
  const placeId = await seedPlace("Everything", {
    Accessibility: [{ "Wheelchair accessible restroom": true }],
    Children: [{ "High chairs": true }, { "Good for kids": true }],
    Amenities: [{ "Free Wi-Fi": true }, { "Wi-Fi": true }],
  });

  assert.deepEqual(await placeFeatures(placeId), [
    { id: "wifi", label: "Wi-Fi" },
    { id: "kidFriendly", label: "Kid-friendly" },
    { id: "wheelchairRestroom", label: "Wheelchair-accessible restroom" },
    { id: "restroom", label: "Restroom" },
  ]);
});

test("place names a Feature by our label, not by Google's spelling", async () => {
  const placeId = await seedPlace("Laptops And Dogs", {
    Highlights: [{ "Good for working on laptop": true }],
    Pets: [{ "Dogs allowed": true }],
  });

  assert.deepEqual(await placeFeatures(placeId), [
    { id: "laptopFriendly", label: "Laptop-friendly" },
    { id: "dogsAllowed", label: "Dog-friendly" },
  ]);
});

test("a null among the Amenities breaks neither the filter nor place", async () => {
  const placeId = await seedPlace("Gaps", {});
  await Place.collection.updateOne(
    { "properties.name": "Gaps" },
    {
      $set: {
        "properties.additionalInfo": {
          Amenities: [null, { "Wi-Fi": true }],
          Children: null,
        },
      },
    },
  );

  assert.deepEqual(await namesFor({ featureIds: ["wifi"] }), ["Gaps"]);
  assert.deepEqual(await placeFeatures(placeId), [{ id: "wifi", label: "Wi-Fi" }]);
});

test("place gives an empty list to a Place without Features; other queries give null", async () => {
  const bare = await seedPlace("Bare", {});
  const hiddenOnly = await seedPlace("Hidden Only", {
    "Service options": [{ "Dine-in": true }],
  });
  const wifi = await seedPlace("Wifi", { Amenities: [{ "Wi-Fi": true }] });
  // Imported straight into the database, so without the schema's default
  await Place.collection.updateOne(
    { "properties.name": "Bare" },
    { $unset: { "properties.additionalInfo": "" } },
  );

  assert.deepEqual(await placeFeatures(bare), []);
  assert.deepEqual(await placeFeatures(hiddenOnly), []);
  assert.equal((await placeFeatures(wifi))?.length, 1);

  const { places, filteredPlaces } = await run(`{
    places { places { properties { features { id } } } }
    filteredPlaces { places { properties { features { id } } } }
  }`);
  const allNull = Array(3).fill({ properties: { features: null } });
  assert.deepEqual(places.places, allNull);
  assert.deepEqual(filteredPlaces.places, allNull);
});

test("an empty list and null filter by nothing", async () => {
  await seedPlace("Wifi", { Amenities: [{ "Wi-Fi": true }] });
  await seedPlace("Bare", {});

  assert.deepEqual(await namesFor({ featureIds: [] }), ["Bare", "Wifi"]);
  assert.deepEqual(await namesFor({ featureIds: null }), ["Bare", "Wifi"]);
});

test("an unknown id finds no Place, alone or beside a known one", async () => {
  await seedPlace("Wifi", { Amenities: [{ "Wi-Fi": true }] });

  assert.deepEqual(await namesFor({ featureIds: ["retired"] }), []);
  assert.deepEqual(await namesFor({ featureIds: ["wifi", "retired"] }), []);
});

test("a repeated id changes nothing", async () => {
  await seedPlace("Wifi", { Amenities: [{ "Wi-Fi": true }] });
  await seedPlace("Bare", {});

  assert.deepEqual(await namesFor({ featureIds: ["wifi", "wifi"] }), ["Wifi"]);
});

test("featureIds narrows together with neighborhood, rating and additionalInfo", async () => {
  const wifiAndCozy: AdditionalInfo = {
    Amenities: [{ "Wi-Fi": true }],
    Atmosphere: [{ Cozy: true }],
  };
  await seedPlace("Match", wifiAndCozy);
  await seedPlace("No Wifi", { Atmosphere: [{ Cozy: true }] });
  await seedPlace("Not Cozy", { Amenities: [{ "Wi-Fi": true }] });
  await seedPlace("Elsewhere", wifiAndCozy, { neighborhood: "Pankow" });
  await seedPlace("Low Rated", wifiAndCozy);
  for (const place of await Place.find()) {
    await Interaction.create({
      placeId: place._id,
      guestId: "guest-1",
      rating: place.properties.name === "Low Rated" ? 2 : 5,
    });
  }

  assert.deepEqual(
    await namesFor({
      featureIds: ["wifi"],
      neighborhood: ["Mitte"],
      minRating: 4,
      additionalInfo: ["Cozy"],
    }),
    ["Match"],
  );
});
