/**
 * The Feature catalogue as an API client sees it: featureGroups lists it and
 * filteredPlaces(featureIds) finds Places by it. Queries run through a real
 * ApolloServer against a throwaway mongod.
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
        { id: "laptopFriendly", label: "Good for laptops" },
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
        { id: "dogsAllowed", label: "Dogs allowed" },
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

async function seedPlace(
  name: string,
  additionalInfo: AdditionalInfo,
  properties: Record<string, unknown> = {},
) {
  await Place.create({
    geometry: { coordinates: [13.4, 52.5] },
    properties: {
      name,
      address: "Somewhere 1, Berlin",
      neighborhood: "Mitte",
      additionalInfo,
      ...properties,
    },
  });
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

test("each Feature finds the Places with any one of its Amenities, and no others", async () => {
  const amenities = new Set(Object.values(AMENITIES_BY_FEATURE).flat());
  for (const amenity of [...amenities, "Dine-in"]) {
    await seedPlace(amenity, { "Some category": [{ [amenity]: true }] });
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
  await seedPlace("No Wifi", { Amenities: [{ "Wi-Fi": false }] });
  await seedPlace("Some Wifi", {
    Amenities: [{ "Wi-Fi": false }, { "Free Wi-Fi": true }],
  });

  assert.deepEqual(await namesFor({ featureIds: ["wifi"] }), ["Some Wifi"]);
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
