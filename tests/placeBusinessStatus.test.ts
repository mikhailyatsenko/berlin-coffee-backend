/**
 * A Place's business status and the `place` error codes as an API client sees
 * them. The client turns NOT_FOUND and BAD_USER_INPUT into a 404 page, so both
 * codes are part of the contract. Queries run through a real ApolloServer
 * against a throwaway mongod.
 *
 * Run: npm test
 */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { ApolloServer } from "@apollo/server";
import mongoose from "mongoose";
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
  return JSON.parse(JSON.stringify(response.body.singleResult));
}

/** Seeds a Place; without `businessStatus` the document has no such field. */
async function seedPlace(
  businessStatus?: string,
  properties: Record<string, unknown> = {},
) {
  const { insertedId } = await Place.collection.insertOne({
    type: "Feature",
    geometry: { type: "Point", coordinates: [13.4, 52.5] },
    properties: {
      name: "Cafe",
      address: "Somewhere 1, Berlin",
      neighborhood: "Mitte",
      ...(businessStatus === undefined ? {} : { businessStatus }),
      ...properties,
    },
  });
  const placeId = insertedId.toString();
  // Keep `place` off ImageKit: its image list comes from the cache.
  cache.set(`images:${placeId}`, [], 60_000);
  return placeId;
}

const PLACE = `query ($placeId: ID!) {
  place(placeId: $placeId) { properties { name businessStatus } }
}`;

async function statusOf(placeId: string) {
  const { data, errors } = await run(PLACE, { placeId });
  assert.equal(errors, undefined);
  return data.place.properties.businessStatus;
}

for (const status of [
  "OPERATIONAL",
  "CLOSED_TEMPORARILY",
  "CLOSED_PERMANENTLY",
]) {
  test(`place returns a Place stored as ${status} with that status`, async () => {
    assert.equal(await statusOf(await seedPlace(status)), status);
  });
}

test("a Place with no stored status is operational", async () => {
  assert.equal(await statusOf(await seedPlace()), "OPERATIONAL");
});

test("a status the schema doesn't know reads as operational, as lists treat it", async () => {
  assert.equal(await statusOf(await seedPlace("FUTURE_OPENING")), "OPERATIONAL");
});

test("a closed Place keeps its Reviews", async () => {
  const placeId = await seedPlace("CLOSED_PERMANENTLY");
  await Interaction.create({
    placeId,
    guestId: "guest-1",
    rating: 4,
    reviewText: "Good coffee",
  });

  const { data, errors } = await run(
    `query ($placeId: ID!) {
      place(placeId: $placeId) { properties { averageRating ratingCount } }
      placeReviews(placeId: $placeId) { reviews { text userRating } }
    }`,
    { placeId },
  );

  assert.equal(errors, undefined);
  assert.deepEqual(data, {
    place: { properties: { averageRating: 4, ratingCount: 1 } },
    placeReviews: { reviews: [{ text: "Good coffee", userRating: 4 }] },
  });
});

test("lists leave the status null", async () => {
  const placeId = await seedPlace("OPERATIONAL", {
    additionalInfo: { Pets: [{ "Dogs allowed": true }] },
  });
  // Rated 4.0 or more, so that it makes a Shortlist too.
  await Interaction.create({ placeId, guestId: "guest-1", rating: 5 });

  const { data, errors } = await run(`{
    places { places { properties { businessStatus } } }
    filteredPlaces { places { properties { businessStatus } } }
    neighborhoodShortlists(neighborhood: "Mitte") {
      id
      places { properties { businessStatus } }
    }
  }`);

  assert.equal(errors, undefined);
  const list = { places: [{ properties: { businessStatus: null } }] };
  assert.deepEqual(data.places, list);
  assert.deepEqual(data.filteredPlaces, list);
  assert.deepEqual(
    data.neighborhoodShortlists.find(
      ({ id }: { id: string }) => id === "dogFriendly",
    ),
    { id: "dogFriendly", ...list },
  );
});

test("place with an unknown id: NOT_FOUND", async () => {
  const { errors } = await run(PLACE, {
    placeId: new mongoose.Types.ObjectId().toString(),
  });
  assert.equal(errors?.[0]?.extensions?.code, "NOT_FOUND");
});

for (const placeId of ["", "not-an-id", "z".repeat(24), "a".repeat(23)]) {
  test(`place with the malformed id "${placeId}": BAD_USER_INPUT`, async () => {
    const { errors } = await run(PLACE, { placeId });
    assert.equal(errors?.[0]?.extensions?.code, "BAD_USER_INPUT");
  });
}
