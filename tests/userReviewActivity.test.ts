/**
 * What userReviewActivity ("My reviews") says about each of a User's Reviews
 * and its Place: queries run through a real ApolloServer, against a throwaway
 * mongod and an ImageKit that only deletes folders.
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

const { default: ImageKit } = await import("imagekit");
const { default: Place } = await import("../src/models/Place.js");
const { default: Interaction } = await import("../src/models/Interaction.js");
const { typeDefs, resolvers } = await import("../src/graphql/index.js");
const { formatError } = await import("../src/graphql/formatError.js");

let imageKitCalls: string[] = [];
const fakeImageKit = ImageKit.prototype as unknown as Record<
  "listFiles" | "deleteFolder",
  () => Promise<unknown>
>;
fakeImageKit.listFiles = async () => {
  imageKitCalls.push("listFiles");
  return [];
};
fakeImageKit.deleteFolder = async () => {
  imageKitCalls.push("deleteFolder");
};

useThrowawayMongod();

beforeEach(async () => {
  imageKitCalls = [];
  await Place.deleteMany({});
  await Interaction.deleteMany({});
});

const server = new ApolloServer({ typeDefs, resolvers, formatError });
const userId = new mongoose.Types.ObjectId();

async function run(query: string, variables: Record<string, unknown> = {}) {
  const response = await server.executeOperation(
    { query, variables },
    {
      contextValue: {
        user: { id: userId.toString(), _id: userId },
      } as Context,
    },
  );
  assert.equal(response.body.kind, "single");
  const { data, errors } = response.body.singleResult;
  assert.equal(errors, undefined);
  // graphql-js builds results on null prototypes; compare them as the client would.
  return JSON.parse(JSON.stringify(data));
}

const myReviews = async () =>
  (
    await run(`{
      userReviewActivity {
        id rating reviewText photoNumbers characteristics createdAt
        placeId placeName placeAddress placeImage placeNeighborhood
        averageRating ratingCount
      }
    }`)
  ).userReviewActivity;

async function aPlace(name: string, properties: object = {}) {
  const place = await Place.create({
    geometry: { coordinates: [13.4, 52.5] },
    properties: { name, address: `${name} street 1, Berlin`, ...properties },
  });
  return place.id as string;
}

async function aReview(placeId: string, fields: object) {
  const review = await Interaction.create({ userId, placeId, ...fields });
  return review.id as string;
}

test("a Review with everything comes with its parts and its Place", async () => {
  const placeId = await aPlace("Full", {
    image: "https://img.test/full.jpg",
    neighborhood: "Mitte",
  });
  await Interaction.create({ placeId, guestId: "guest-1", rating: 4 });
  const id = await aReview(placeId, {
    rating: 5,
    reviewText: "Great filter",
    reviewImages: 3,
    removedPhotoNumbers: [2],
    characteristics: { freeWifi: true, petFriendly: true },
    date: new Date("2026-12-01T10:00:00Z"),
  });

  assert.deepEqual(await myReviews(), [
    {
      id,
      rating: 5,
      reviewText: "Great filter",
      photoNumbers: [1, 3],
      characteristics: ["freeWifi", "petFriendly"],
      createdAt: "2026-12-01T10:00:00.000Z",
      placeId,
      placeName: "Full",
      placeAddress: "Full street 1, Berlin",
      placeImage: "https://img.test/full.jpg",
      placeNeighborhood: "Mitte",
      averageRating: 4.5,
      ratingCount: 2,
    },
  ]);
  assert.deepEqual(imageKitCalls, []);
});

test("a Review with a Rating only has empty lists and no Review text", async () => {
  const placeId = await aPlace("Rated");
  const id = await aReview(placeId, { rating: 3 });

  const [{ createdAt, ...review }] = await myReviews();
  assert.ok(createdAt);
  assert.deepEqual(review, {
    id,
    rating: 3,
    reviewText: null,
    photoNumbers: [],
    characteristics: [],
    placeId,
    placeName: "Rated",
    placeAddress: "Rated street 1, Berlin",
    placeImage: "",
    placeNeighborhood: null,
    averageRating: 3,
    ratingCount: 1,
  });
});

test("a Review with Photos only is listed, without an Average rating when the Place has none", async () => {
  const placeId = await aPlace("Pictured", { neighborhood: "Pankow" });
  const id = await aReview(placeId, { reviewImages: 2 });

  const [{ createdAt, ...review }] = await myReviews();
  assert.ok(createdAt);
  assert.deepEqual(review, {
    id,
    rating: null,
    reviewText: null,
    photoNumbers: [1, 2],
    characteristics: [],
    placeId,
    placeName: "Pictured",
    placeAddress: "Pictured street 1, Berlin",
    placeImage: "",
    placeNeighborhood: "Pankow",
    averageRating: null,
    ratingCount: 0,
  });
});

test("only Characteristics, a Favorite or removed Photos don't make a listed Review", async () => {
  await aReview(await aPlace("Marked"), {
    characteristics: { freeWifi: true },
  });
  await aReview(await aPlace("Saved"), { isFavorite: true });
  await aReview(await aPlace("Emptied"), {
    reviewImages: 1,
    removedPhotoNumbers: [1],
  });

  assert.deepEqual(await myReviews(), []);
});

test("the latest Review comes first; a closed Place stays, a deleted one is left out, others' Reviews too", async () => {
  const closed = await aPlace("Closed", {
    businessStatus: "CLOSED_PERMANENTLY",
  });
  const open = await aPlace("Open");
  const deleted = await aPlace("Deleted");
  const reviewed = await aPlace("Newest");
  await aReview(open, { rating: 4, date: new Date("2026-10-02") });
  await aReview(reviewed, { rating: 4, date: new Date("2026-10-04") });
  await aReview(closed, { rating: 4, date: new Date("2026-10-01") });
  await aReview(deleted, { rating: 4, date: new Date("2026-10-03") });
  await Place.deleteOne({ _id: deleted });
  await Interaction.create({
    placeId: await aPlace("Elsewhere"),
    userId: new mongoose.Types.ObjectId(),
    rating: 5,
  });

  assert.deepEqual(
    (await myReviews()).map((r: { placeName: string }) => r.placeName),
    ["Newest", "Open", "Closed"],
  );
});

test("the id works for deleteReview, after which the Review is gone", async () => {
  await aReview(await aPlace("Kept"), { rating: 4 });
  await aReview(await aPlace("Dropped"), {
    rating: 5,
    reviewText: "Bye",
    reviewImages: 2,
    characteristics: { freeWifi: true },
    date: new Date("2100-01-01"),
  });
  const [dropped, kept] = await myReviews();
  assert.equal(dropped.placeName, "Dropped");

  await run(
    `mutation ($id: ID!) {
      deleteReview(reviewId: $id, deleteOptions: "deleteAll") { reviewId }
    }`,
    { id: dropped.id },
  );

  assert.deepEqual(await myReviews(), [kept]);
});

test("the query the site sent before the new fields still works", async () => {
  const placeId = await aPlace("Old");
  await aReview(placeId, {
    rating: 5,
    reviewText: "Nice",
    date: new Date("2026-12-01T10:00:00Z"),
  });

  const data = await run(`query UserReviewActivity {
    userReviewActivity {
      rating
      reviewText
      placeId
      placeName
      averageRating
      createdAt
    }
  }`);

  assert.deepEqual(data.userReviewActivity, [
    {
      rating: 5,
      reviewText: "Nice",
      placeId,
      placeName: "Old",
      averageRating: 5,
      createdAt: "2026-12-01T10:00:00.000Z",
    },
  ]);
});
