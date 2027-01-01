/**
 * nearbyPlaces: up to four good Places near a Place, those that share a theme
 * with it first. Queries run through a real ApolloServer against a throwaway
 * mongod.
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

useThrowawayMongod();

const server = new ApolloServer({ typeDefs, resolvers, formatError });

beforeEach(async () => {
  await Place.deleteMany({});
  await Interaction.deleteMany({});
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

const LAPTOP = "Good for working on laptop";
const DOGS = "Dogs allowed";
const TERRACE = "Outdoor seating";

const HERE: Position = [13.4, 52.5];
/** A point this far north of HERE: a degree of latitude is about 111.2 km. */
const north = (km: number): Position => [HERE[0], HERE[1] + km / 111.2];
/** And east: at this latitude a degree of longitude is only about 67.7 km. */
const east = (km: number): Position => [HERE[0] + km / 67.7, HERE[1]];

let guestCounter = 0;

/** Seeds a Place with one Rating per entry of `ratings`, each from its own Guest. */
async function seedPlace(
  name: string,
  coordinates: Position,
  {
    _id = new mongoose.Types.ObjectId(),
    amenities = [],
    ratings = [5],
    ...properties
  }: {
    _id?: mongoose.Types.ObjectId;
    amenities?: string[];
    ratings?: number[];
  } & Record<string, unknown> = {},
) {
  await Place.create({
    _id,
    geometry: { coordinates },
    properties: {
      name,
      address: "Somewhere 1, Berlin",
      neighborhood: "Mitte",
      additionalInfo: { Amenities: amenities.map((a) => ({ [a]: true })) },
      ...properties,
    },
  });
  await Interaction.insertMany(
    ratings.map((rating) => ({
      placeId: _id,
      guestId: `guest-${++guestCounter}`,
      rating,
    })),
  );
  return _id.toString();
}

const NAMES = `query ($placeId: ID!) {
  nearbyPlaces(placeId: $placeId) { properties { name } }
}`;

async function namesNear(placeId: string): Promise<string[]> {
  const { nearbyPlaces } = await run(NAMES, { placeId });
  return nearbyPlaces.map(
    (place: { properties: { name: string } }) => place.properties.name,
  );
}

test("four Places at most, those that share a theme first, all by distance", async () => {
  const placeId = await seedPlace("Here", HERE, { amenities: [LAPTOP, DOGS] });
  await seedPlace("Other near", north(0.2));
  await seedPlace("Other theme", north(0.3), { amenities: [TERRACE] });
  await seedPlace("Other far", north(0.5));
  await seedPlace("Laptops", north(2.5), { amenities: [LAPTOP] });
  await seedPlace("Dogs", north(-1), { amenities: [DOGS, TERRACE] });

  assert.deepEqual(await namesNear(placeId), [
    "Other near",
    "Other theme",
    "Dogs",
    "Laptops",
  ]);
});

test("with four that share a theme near by, no others, however close", async () => {
  const placeId = await seedPlace("Here", HERE, { amenities: [LAPTOP] });
  await seedPlace("Other", north(0.1));
  for (const km of [2.5, 1, 2, 1.5, 0.5]) {
    await seedPlace(`Laptops ${km}`, north(km), { amenities: [LAPTOP] });
  }

  assert.deepEqual(await namesNear(placeId), [
    "Laptops 0.5",
    "Laptops 1",
    "Laptops 1.5",
    "Laptops 2",
  ]);
});

test("a Place without a theme gets the nearest ones", async () => {
  const placeId = await seedPlace("Here", HERE);
  await seedPlace("Fifth", north(2.5), { amenities: [LAPTOP] });
  await seedPlace("Third", north(1.5));
  await seedPlace("Second", north(1), { amenities: [DOGS] });
  await seedPlace("First", north(0.5));
  await seedPlace("Fourth", north(2));

  assert.deepEqual(await namesNear(placeId), [
    "First",
    "Second",
    "Third",
    "Fourth",
  ]);
});

test("the distance is over the ground, not in degrees", async () => {
  const placeId = await seedPlace("Here", HERE);
  // 0.0222 degrees of longitude against 0.018 of latitude
  await seedPlace("East", east(1.5));
  await seedPlace("North", north(2));

  assert.deepEqual(await namesNear(placeId), ["East", "North"]);
});

test("only Places within 3 km, as many as there are", async () => {
  const placeId = await seedPlace("Here", HERE, { amenities: [LAPTOP] });
  await seedPlace("Beyond to the north", north(3.05), { amenities: [LAPTOP] });
  await seedPlace("Beyond to the east", east(3.05), { amenities: [LAPTOP] });
  assert.deepEqual(await namesNear(placeId), []);

  await seedPlace("Within to the north", north(2.95));
  await seedPlace("Within to the east", east(2.9));
  assert.deepEqual(await namesNear(placeId), [
    "Within to the east",
    "Within to the north",
  ]);
});

test("the Average rating must be 4.0 before rounding", async () => {
  const placeId = await seedPlace("Here", HERE, { ratings: [1] });
  await seedPlace("Exactly 4", north(1), { ratings: [3, 5] });
  // 3.96, shown as 4.0
  await seedPlace("Just under", north(0.5), {
    ratings: [...Array(24).fill(4), 3],
  });
  await seedPlace("Unrated", north(0.6), { ratings: [] });

  assert.deepEqual(await namesNear(placeId), ["Exactly 4"]);
});

test("good Places are found behind many that are not", async () => {
  const placeId = await seedPlace("Here", HERE, { amenities: [LAPTOP] });
  for (let i = 0; i < 40; i++) {
    await seedPlace(`Poor ${i}`, north(0.1 + i * 0.01), {
      amenities: [LAPTOP],
      ratings: [2],
    });
  }
  await seedPlace("Good laptops", north(2), { amenities: [LAPTOP] });
  await seedPlace("Good other", north(1));

  assert.deepEqual(await namesNear(placeId), ["Good other", "Good laptops"]);
});

test("equal distances go by id", async () => {
  const placeId = await seedPlace("Here", HERE);
  for (const digit of ["3", "1", "5", "2", "4"]) {
    await seedPlace(digit, north(1), {
      _id: new mongoose.Types.ObjectId(digit.repeat(24)),
    });
  }

  assert.deepEqual(await namesNear(placeId), ["1", "2", "3", "4"]);
});

test("closed Places are left out, but one has nearby Places itself", async () => {
  const closed = await seedPlace("Closed for good", HERE, {
    businessStatus: "CLOSED_PERMANENTLY",
  });
  const open = await seedPlace("Open", north(0.5));
  await seedPlace("Closed for now", north(0.2), {
    businessStatus: "CLOSED_TEMPORARILY",
  });

  assert.deepEqual(await namesNear(closed), ["Open"]);
  assert.deepEqual(await namesNear(open), []);
});

test("an unknown id is NOT_FOUND, a malformed one BAD_USER_INPUT", async () => {
  for (const [placeId, code] of [
    ["0123456789abcdef01234567", "NOT_FOUND"],
    ["nonsense", "BAD_USER_INPUT"],
    ["", "BAD_USER_INPUT"],
  ]) {
    const { errors } = await execute(NAMES, { placeId });
    assert.equal(errors?.[0]?.extensions.code, code, placeId);
  }
});

test("a Place is the same as in places, and has the caller's own fields", async () => {
  const placeId = await seedPlace("Here", HERE);
  const openingHours = [{ day: "Monday", hours: "8 AM to 6 PM" }];
  const nearId = await seedPlace("Near", north(1), {
    amenities: [LAPTOP, TERRACE],
    ratings: [5, 4, 4],
    openingHours,
  });
  const userId = new mongoose.Types.ObjectId();
  await Interaction.create([
    {
      placeId: nearId,
      userId,
      rating: 3,
      isFavorite: true,
      characteristics: { freeWifi: true },
    },
    { placeId: nearId, guestId: "the-guest", rating: 5 },
  ]);

  const shared = `id type geometry { type coordinates } properties {
    id name description address image instagram averageRating ratingCount
    favoriteCount isFavorite shortlistIds neighborhood googleId
    openingHours { day hours } additionalInfo
  }`;
  const query = `query ($placeId: ID!) {
    nearbyPlaces(placeId: $placeId) { ${shared} }
    own: nearbyPlaces(placeId: $placeId) {
      properties { isFavorite ownRating ownCharacteristics }
    }
    places { places { ${shared} } }
  }`;
  const callers: [string, TestContext, Record<string, unknown>][] = [
    [
      "User",
      { user: { id: userId.toString() } },
      { isFavorite: true, ownRating: 3, ownCharacteristics: ["freeWifi"] },
    ],
    [
      "Guest",
      {
        guest: { status: "valid", identity: { guestId: "the-guest" } },
      } as TestContext,
      { isFavorite: false, ownRating: 5, ownCharacteristics: [] },
    ],
    [
      "nobody",
      {},
      { isFavorite: false, ownRating: null, ownCharacteristics: null },
    ],
  ];
  for (const [caller, context, own] of callers) {
    const data = await run(query, { placeId }, context);
    assert.deepEqual(data.own, [{ properties: own }], caller);
    assert.deepEqual(
      data.nearbyPlaces,
      data.places.places.filter(({ id }: { id: string }) => id === nearId),
      caller,
    );
    const { properties } = data.nearbyPlaces[0];
    // (5 + 4 + 4 + 3 + 5) / 5
    assert.equal(properties.averageRating, 4.2);
    assert.equal(properties.ratingCount, 5);
    assert.equal(properties.favoriteCount, 1);
    assert.deepEqual(properties.shortlistIds, ["work", "outdoorSeating"]);
    assert.deepEqual(properties.openingHours, openingHours);
    assert.equal(properties.additionalInfo, null);
  }
});

test("it works without the 2dsphere index, which production doesn't have", async () => {
  const placeId = await seedPlace("Here", HERE);
  await seedPlace("Near", north(1));
  await seedPlace("Far", north(4));
  await Place.collection.dropIndexes();
  try {
    assert.deepEqual(Object.keys(await Place.collection.indexInformation()), [
      "_id_",
    ]);
    assert.deepEqual(await namesNear(placeId), ["Near"]);
  } finally {
    await Place.createIndexes();
  }
});
