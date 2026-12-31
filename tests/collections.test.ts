/**
 * The Collections: every visible Place in one Ortsteil that suits a theme and
 * has an Average rating of at least 4.0. Queries run through a real
 * ApolloServer against a throwaway mongod.
 *
 * Run: npm test
 */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { ApolloServer } from "@apollo/server";
import mongoose from "mongoose";
import type { Position } from "../src/geography/ortsteile.js";
import type { Context } from "../src/graphql/context.js";
import type { TestContext } from "./support/callResolver.js";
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
  cache.clear();
});

async function execute(
  query: string,
  variables: Record<string, unknown> = {},
  context: TestContext = {},
) {
  const response = await server.executeOperation(
    { query, variables },
    { contextValue: context as Context },
  );
  assert.equal(response.body.kind, "single");
  // graphql-js builds results on null prototypes; compare them as the client would.
  return JSON.parse(JSON.stringify(response.body.singleResult));
}

async function run(...args: Parameters<typeof execute>) {
  const { data, errors } = await execute(...args);
  assert.equal(errors, undefined);
  return data;
}

// Points well inside, read from the official map (see placeOrtsteil.test.ts).
const KREUZBERG: Position = [13.4163, 52.5018]; // Oranienplatz
const FRIEDRICHSHAIN: Position = [13.4595, 52.511]; // Boxhagener Platz
const MITTE: Position = [13.4132, 52.5219]; // Alexanderplatz

const LAPTOP = "Good for working on laptop";

let guestCounter = 0;

/** Seeds a Place in Kreuzberg with one Rating per entry of `ratings`, each from its own Guest. */
async function seedPlace(
  name: string,
  amenities: string[],
  ratings: number[],
  {
    coordinates = KREUZBERG,
    ...properties
  }: { coordinates?: Position } & Record<string, unknown> = {},
) {
  const place = await Place.create({
    geometry: { coordinates },
    properties: {
      name,
      address: "Somewhere 1, Berlin",
      neighborhood: "Friedrichshain-Kreuzberg",
      additionalInfo: { Amenities: amenities.map((a) => ({ [a]: true })) },
      ...properties,
    },
  });
  await Interaction.insertMany(
    ratings.map((rating) => ({
      placeId: place._id,
      guestId: `guest-${++guestCounter}`,
      rating,
    })),
  );
  return place._id.toString();
}

const COLLECTION = `query ($ortsteil: ID!, $theme: ID!) {
  collection(ortsteil: $ortsteil, theme: $theme) {
    total
    places {
      id
      properties {
        name
        isFavorite
        ownRating
        ownCharacteristics
        openingHours { day hours }
        features { id label }
      }
    }
  }
}`;

async function collection(
  ortsteil: string,
  theme: string,
  context: TestContext = {},
) {
  return (await run(COLLECTION, { ortsteil, theme }, context)).collection;
}

const names = (list: { places: { properties: { name: string } }[] }) =>
  list.places.map((p) => p.properties.name);

test("a Collection holds the Places of its Ortsteil that have the theme's Feature", async () => {
  await seedPlace("Laptops", [LAPTOP], [5]);
  await seedPlace("Brunch", ["Brunch"], [5]);
  await seedPlace("Dogs", ["Dogs allowed inside"], [5]);
  await seedPlace("Terrace", ["Outdoor seating"], [5]);
  await seedPlace("Wi-Fi only", ["Wi-Fi"], [5]);
  await seedPlace("Across the river", [LAPTOP, "Outdoor seating"], [5], {
    coordinates: FRIEDRICHSHAIN,
  });

  for (const [theme, name] of [
    ["work", "Laptops"],
    ["breakfastBrunch", "Brunch"],
    ["dogFriendly", "Dogs"],
    ["outdoorSeating", "Terrace"],
  ]) {
    const found = await collection("kreuzberg", theme);
    assert.deepEqual(names(found), [name], theme);
    assert.equal(found.total, 1, theme);
  }
});

test("the Ortsteil comes from the coordinates, whatever Neighborhood is stored", async () => {
  await seedPlace("Mislabelled", [LAPTOP], [5], { neighborhood: "Pankow" });

  assert.deepEqual(names(await collection("kreuzberg", "work")), [
    "Mislabelled",
  ]);
});

test("closed Places and those under 4.0 before rounding are left out", async () => {
  await seedPlace("Exactly", [LAPTOP], [4]);
  // 24 fours and a three: 3.96, shown as 4.0.
  await seedPlace("Almost", [LAPTOP], [...Array(24).fill(4), 3]);
  await seedPlace("Unrated", [LAPTOP], []);
  await seedPlace("Closed", [LAPTOP], [5], {
    businessStatus: "CLOSED_PERMANENTLY",
  });
  await seedPlace("Paused", [LAPTOP], [5], {
    businessStatus: "CLOSED_TEMPORARILY",
  });

  assert.deepEqual(names(await collection("kreuzberg", "work")), ["Exactly"]);
});

test("a Collection isn't cut off; it goes in the Best-rated order", async () => {
  await seedPlace("Eel", [LAPTOP], [4]);
  await seedPlace("Bee", [LAPTOP], [4, 5]);
  await seedPlace("Cat", [LAPTOP], [4, 4, 5, 4]);
  await seedPlace("Zed", [LAPTOP], [5]);
  await seedPlace("Many", [LAPTOP], [5, 4, 5, 4]);
  await seedPlace("Dog", [LAPTOP], [4]);
  await seedPlace("Ant", [LAPTOP], [5, 4]);

  const work = await collection("kreuzberg", "work");

  assert.deepEqual(names(work), [
    // Weighted ratings
    "Zed", // 27.5 / 6 = 4.583
    "Many", // 4.5, 4 Ratings
    "Ant", // 4.5, 2 Ratings
    "Bee", // 4.5, 2 Ratings
    "Dog", // 26.5 / 6 = 4.417
    "Eel", // the same
    "Cat", // 39.5 / 9 = 4.389
  ]);
  assert.equal(work.total, 7);
});

test("each Place has its weekly hours and Features", async () => {
  const openingHours = [
    { day: "Monday", hours: "8 AM to 6 PM" },
    { day: "Tuesday", hours: "Closed" },
  ];
  await seedPlace("Known", [LAPTOP, "Free Wi-Fi"], [5, 5], { openingHours });
  await seedPlace("Unknown", [LAPTOP], [5]);

  const { places } = await collection("kreuzberg", "work");

  const laptops = { id: "laptopFriendly", label: "Good for laptops" };
  assert.deepEqual(
    places.map(
      ({ properties: { openingHours, features } }: any) => ({
        openingHours,
        features,
      }),
    ),
    [
      { openingHours, features: [laptops, { id: "wifi", label: "Wi-Fi" }] },
      { openingHours: [], features: [laptops] },
    ],
  );
});

test("Favorite and own Rating are the caller's, User or Guest", async () => {
  const placeId = await seedPlace("Cafe", [LAPTOP], [5]);
  const userId = new mongoose.Types.ObjectId();
  await Interaction.create({
    placeId,
    userId,
    rating: 4,
    isFavorite: true,
    characteristics: { freeWifi: true },
  });
  await Interaction.create({ placeId, guestId: "own-guest", rating: 5 });

  const own = async (context: TestContext) => {
    const [{ properties }] = (await collection("kreuzberg", "work", context))
      .places;
    const { isFavorite, ownRating, ownCharacteristics } = properties;
    return { isFavorite, ownRating, ownCharacteristics };
  };

  assert.deepEqual(await own({ user: { id: userId.toString() } }), {
    isFavorite: true,
    ownRating: 4,
    ownCharacteristics: ["freeWifi"],
  });
  assert.deepEqual(
    await own({
      guest: {
        status: "valid",
        identity: { guestId: "own-guest" },
      } as TestContext["guest"],
    }),
    { isFavorite: false, ownRating: 5, ownCharacteristics: [] },
  );
  assert.deepEqual(await own({}), {
    isFavorite: false,
    ownRating: null,
    ownCharacteristics: null,
  });
});

test("an unknown Ortsteil or theme is a BAD_USER_INPUT error", async () => {
  for (const variables of [
    { ortsteil: "atlantis", theme: "work" },
    { ortsteil: "Kreuzberg", theme: "work" },
    { ortsteil: "kreuzberg", theme: "vegan" },
    { ortsteil: "kreuzberg", theme: "laptopFriendly" },
  ]) {
    const { errors } = await execute(COLLECTION, variables);
    assert.equal(
      errors?.[0]?.extensions.code,
      "BAD_USER_INPUT",
      JSON.stringify(variables),
    );
  }
});

test("a Collection without Places is empty, not an error", async () => {
  assert.deepEqual(await collection("schoeneberg", "work"), {
    total: 0,
    places: [],
  });
});

const SUMMARY = `{
  collections { ortsteil { id name neighborhood } theme total }
}`;

type Summary = {
  ortsteil: { id: string; name: string; neighborhood: string };
  theme: string;
  total: number;
}[];

const summary = async (context: TestContext = {}): Promise<Summary> =>
  (await run(SUMMARY, {}, context)).collections;

/** Places of every kind on both sides of the river, and some that don't count. */
async function seedBothOrtsteile() {
  const all = [LAPTOP, "Breakfast", "Dogs allowed", "Outdoor seating"];
  const friedrichshain = { coordinates: FRIEDRICHSHAIN };
  await seedPlace("K everything", all, [5]);
  await seedPlace("K laptops", [LAPTOP, "Wi-Fi"], [4]);
  await seedPlace("K dogs outside", ["Dogs allowed outside"], [4, 5]);
  await seedPlace("K almost", all, [...Array(24).fill(4), 3]);
  await seedPlace("K closed", all, [5], {
    businessStatus: "CLOSED_PERMANENTLY",
  });
  await seedPlace("F everything", all, [4], friedrichshain);
  await seedPlace("F brunch", ["Brunch"], [5], friedrichshain);
  await seedPlace("F terrace", ["Outdoor seating"], [5], friedrichshain);
  await seedPlace("F low", all, [3], friedrichshain);
}

test("the summary has all 28 Collections, those without Places too", async () => {
  await seedPlace("Laptops", [LAPTOP], [5], {
    coordinates: MITTE,
    neighborhood: "Mitte",
  });
  // Tegel: in Berlin, outside the seven.
  await seedPlace("Far away", [LAPTOP], [5], { coordinates: [13.28, 52.58] });

  const collections = await summary();

  const ortsteile = [
    ["mitte", "Mitte", "Mitte"],
    ["charlottenburg", "Charlottenburg", "Charlottenburg-Wilmersdorf"],
    ["prenzlauer-berg", "Prenzlauer Berg", "Pankow"],
    ["kreuzberg", "Kreuzberg", "Friedrichshain-Kreuzberg"],
    ["friedrichshain", "Friedrichshain", "Friedrichshain-Kreuzberg"],
    ["neukoelln", "Neukölln", "Neukölln"],
    ["schoeneberg", "Schöneberg", "Tempelhof-Schöneberg"],
  ];
  const themes = ["work", "dogFriendly", "outdoorSeating", "breakfastBrunch"];
  assert.equal(collections.length, 28);
  assert.deepEqual(
    collections,
    ortsteile.flatMap(([id, name, neighborhood]) =>
      themes.map((theme) => ({
        ortsteil: { id, name, neighborhood },
        theme,
        total: id === "mitte" && theme === "work" ? 1 : 0,
      })),
    ),
  );
});

test("a list's length, its total and the summary's number agree", async () => {
  await seedBothOrtsteile();

  const collections = await summary();

  for (const { ortsteil, theme, total } of collections) {
    const list = await collection(ortsteil.id, theme);
    assert.equal(list.total, total, `${ortsteil.id} ${theme}`);
    assert.equal(list.places.length, total, `${ortsteil.id} ${theme}`);
  }
  assert.deepEqual(
    collections
      .filter(({ total }) => total > 0)
      .map(({ ortsteil, theme, total }) => [ortsteil.id, theme, total]),
    [
      ["kreuzberg", "work", 2],
      ["kreuzberg", "dogFriendly", 2],
      ["kreuzberg", "outdoorSeating", 1],
      ["kreuzberg", "breakfastBrunch", 1],
      ["friedrichshain", "work", 1],
      ["friedrichshain", "dogFriendly", 1],
      ["friedrichshain", "outdoorSeating", 2],
      ["friedrichshain", "breakfastBrunch", 2],
    ],
  );
});

test("in Friedrichshain-Kreuzberg a theme's two Collections add up to its Shortlist", async () => {
  await seedBothOrtsteile();

  const { neighborhoodShortlists: shortlists } = await run(
    `{ neighborhoodShortlists(neighborhood: "Friedrichshain-Kreuzberg") { id total } }`,
  );
  const collections = await summary();

  assert.deepEqual(
    shortlists.map(({ id }: { id: string }) => ({
      id,
      total: collections
        .filter(
          ({ ortsteil, theme }) =>
            theme === id &&
            ortsteil.neighborhood === "Friedrichshain-Kreuzberg",
        )
        .reduce((sum, { total }) => sum + total, 0),
    })),
    shortlists,
  );
  assert.deepEqual(
    shortlists.map(({ total }: { total: number }) => total),
    [3, 3, 3, 3],
  );
});

test("the summary doesn't query the database per Collection, nor again within minutes", async () => {
  await seedBothOrtsteile();
  let queries = 0;
  mongoose.set("debug", () => void queries++);
  try {
    const first = await summary();
    assert.ok(queries > 0 && queries < 4, `${queries} queries`);

    queries = 0;
    assert.deepEqual(await summary(), first);
    assert.equal(queries, 0);
  } finally {
    mongoose.set("debug", false);
  }
});
