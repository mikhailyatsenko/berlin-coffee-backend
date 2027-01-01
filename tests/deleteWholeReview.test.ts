/**
 * What deleteReview takes with it and what placeReviews still shows afterwards:
 * the Characteristics, the Favorite, and a first Photo that is still uploading
 * — against a throwaway mongod and a fake ImageKit bucket. Ownership is covered
 * in tests/deleteReviewOwnership.test.ts, the upload fence of a Review that
 * already has Photos in tests/deleteReviewLeaseRace.test.ts.
 *
 * Run: npm test
 */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import sharp from "sharp";
import type { IUser } from "../src/models/User.js";
import type { IGuestIdentity } from "../src/models/GuestIdentity.js";
import { setTestEnv, useThrowawayMongod } from "./support/mongod.js";
import { clientCode } from "./support/clientCode.js";
import { callResolver, type TestContext } from "./support/callResolver.js";

setTestEnv({ REVIEW_IMAGE_UPLOAD_TIMEOUT_MS: "1000" });

const { default: ImageKit } = await import("imagekit");
const { default: Place } = await import("../src/models/Place.js");
const { default: Interaction } = await import("../src/models/Interaction.js");
const { cache } = await import("../src/utils/cache.js");
const { deleteReviewResolver } = await import(
  "../src/graphql/resolvers/deleteReviewResolver/deleteReviewResolver.js"
);
const { placeResolver } = await import(
  "../src/graphql/resolvers/placeResolver/placeResolver.js"
);
const { placeReviewsResolver } = await import(
  "../src/graphql/resolvers/placeReviewsResolver/placeReviewsResolver.js"
);
const { toggleCharacteristicResolver } = await import(
  "../src/graphql/resolvers/toggleCharacteristicResolver/toggleCharacteristicResolver.js"
);
const { uploadReviewImageResolver } = await import(
  "../src/graphql/resolvers/uploadReviewImageResolver/uploadReviewImageResolver.js"
);

// --- fake ImageKit ---------------------------------------------------------

type FakeImageKit = {
  upload: (opts: { fileName: string; folder: string }) => Promise<{
    filePath: string;
  }>;
  deleteFolder: (folderPath: string) => Promise<void>;
};
const fakeImageKit = ImageKit.prototype as unknown as FakeImageKit;

/** When true, uploads wait for releaseUpload. */
let holdUploads = false;
let releaseUpload: () => void = () => {};
let uploadCalls = 0;
let failFolderDeletes = false;

fakeImageKit.upload = async function (opts) {
  uploadCalls++;
  if (holdUploads) {
    await new Promise<void>((resolve) => {
      releaseUpload = resolve;
    });
  }
  return { filePath: `/${opts.folder}/${opts.fileName}` };
};
fakeImageKit.deleteFolder = async function () {
  if (failFolderDeletes) throw { message: "Internal server error" };
};

/** An assert.rejects validator for the code the client sees, after formatError. */
const withCode = (code: string) => (error: unknown) => {
  assert.equal(clientCode(error), code);
  return true;
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// --- mongod ------------------------------------------------------------

useThrowawayMongod();

beforeEach(async () => {
  holdUploads = false;
  releaseUpload = () => {};
  uploadCalls = 0;
  failFolderDeletes = false;
  await Place.deleteMany({});
  await Interaction.deleteMany({});
});

// --- helpers -----------------------------------------------------------

type Owner = { userId: mongoose.Types.ObjectId } | { guestId: string };
type DeleteOptions = "deleteReviewText" | "deleteRating" | "deleteAll";

const aUser = (): Owner => ({ userId: new mongoose.Types.ObjectId() });
const aGuest = (): Owner => ({ guestId: crypto.randomUUID() });

function contextOf(owner: Owner): TestContext {
  if ("userId" in owner) {
    return { user: { id: owner.userId.toString() } as Partial<IUser> };
  }
  const identity = { guestId: owner.guestId } as IGuestIdentity;
  return { guest: { status: "valid", identity } };
}

async function aPlace() {
  const place = await Place.create({
    geometry: { coordinates: [13.4, 52.5] },
    properties: { name: "Reviewed", address: "Somewhere 1, Berlin" },
  });
  // `place` reads its images from the cache before ImageKit
  cache.set(`images:${place._id}`, [], 60_000);
  return place._id.toString();
}

const ALL_MARKED = {
  deliciousFilterCoffee: true,
  pleasantAtmosphere: true,
  friendlyStaff: true,
  freeWifi: true,
  yummyEats: true,
  affordablePrices: true,
  petFriendly: true,
  outdoorSeating: true,
};

async function aReview(placeId: string, owner: Owner, fields: object = {}) {
  const review = await Interaction.create({
    ...owner,
    placeId,
    rating: 4,
    reviewText: "nice",
    ...fields,
  });
  return review.id as string;
}

const deleteReview = (
  reviewId: string,
  deleteOptions: DeleteOptions,
  owner: Owner,
) =>
  callResolver(
    deleteReviewResolver,
    { reviewId, deleteOptions },
    contextOf(owner),
  );

const placeOf = async (placeId: string, owner: Owner) =>
  (await callResolver(placeResolver, { placeId }, contextOf(owner))).properties;

const reviewsOf = async (placeId: string, owner: Owner) =>
  (await callResolver(placeReviewsResolver, { placeId }, contextOf(owner)))
    .reviews;

const png = (
  await sharp({
    create: { width: 8, height: 8, channels: 3, background: "#888" },
  })
    .png()
    .toBuffer()
).toString("base64");

const upload = (reviewId: string, owner: Owner) =>
  callResolver(
    uploadReviewImageResolver,
    { reviewId, fileBuffer: png },
    contextOf(owner),
  );

/** Every Characteristic of the Place has these numbers. */
function assertEveryCharacteristic(
  counts: Awaited<ReturnType<typeof placeOf>>["characteristicCounts"],
  expected: { pressed: boolean; count: number },
  message: string,
) {
  for (const name of Object.keys(ALL_MARKED) as (keyof typeof ALL_MARKED)[]) {
    assert.deepEqual(counts?.[name], expected, `${message}: ${name}`);
  }
}

// --- Characteristics and the Favorite ------------------------------------

test("deleteAll takes the Characteristics and leaves the Favorite, for a User and a Guest, with and without Photos", async () => {
  for (const reviewImages of [0, 2]) {
    for (const owner of [aUser(), aGuest()]) {
      const name = `${Object.keys(owner)[0]}, ${reviewImages} Photos`;
      const placeId = await aPlace();
      await aReview(placeId, aGuest(), { characteristics: ALL_MARKED });
      const reviewId = await aReview(placeId, owner, {
        characteristics: ALL_MARKED,
        isFavorite: true,
        reviewImages,
      });
      assertEveryCharacteristic(
        (await placeOf(placeId, owner)).characteristicCounts,
        { pressed: true, count: 2 },
        name,
      );

      await deleteReview(reviewId, "deleteAll", owner);

      const place = await placeOf(placeId, owner);
      assertEveryCharacteristic(
        place.characteristicCounts,
        { pressed: false, count: 1 },
        name,
      );
      assert.equal(place.isFavorite, true, name);
      assert.equal(place.favoriteCount, 1, name);
    }
  }
});

test("deleteRating and deleteReviewText leave the Characteristics", async () => {
  for (const deleteOptions of ["deleteRating", "deleteReviewText"] as const) {
    for (const reviewImages of [0, 2]) {
      const owner = aUser();
      const placeId = await aPlace();
      const reviewId = await aReview(placeId, owner, {
        characteristics: ALL_MARKED,
        reviewImages,
      });

      await deleteReview(reviewId, deleteOptions, owner);

      assertEveryCharacteristic(
        (await placeOf(placeId, owner)).characteristicCounts,
        { pressed: true, count: 1 },
        deleteOptions,
      );
    }
  }
});

test("a Characteristic is marked again after deleteAll with one toggle", async () => {
  const owner = aUser();
  const placeId = await aPlace();
  const reviewId = await aReview(placeId, owner, {
    characteristics: ALL_MARKED,
  });
  await deleteReview(reviewId, "deleteAll", owner);

  await callResolver(
    toggleCharacteristicResolver,
    { placeId, characteristic: "freeWifi" },
    contextOf(owner),
  );

  const { characteristicCounts } = await placeOf(placeId, owner);
  assert.deepEqual(characteristicCounts?.freeWifi, { pressed: true, count: 1 });
  assert.deepEqual(characteristicCounts?.petFriendly, {
    pressed: false,
    count: 0,
  });
});

test("a failing folder delete leaves the Characteristics too", async () => {
  const owner = aUser();
  const placeId = await aPlace();
  const reviewId = await aReview(placeId, owner, {
    characteristics: ALL_MARKED,
    reviewImages: 2,
  });
  failFolderDeletes = true;

  await assert.rejects(
    deleteReview(reviewId, "deleteAll", owner),
    withCode("INTERNAL_SERVER_ERROR"),
  );

  assertEveryCharacteristic(
    (await placeOf(placeId, owner)).characteristicCounts,
    { pressed: true, count: 1 },
    "after the failure",
  );
});

// --- which Reviews placeReviews shows -------------------------------------

test("placeReviews shows a Review with only Photos, and not one with only Characteristics or a Favorite", async () => {
  const placeId = await aPlace();
  const user = aUser();
  const guest = aGuest();
  const bare = { rating: undefined, reviewText: undefined };
  const byUser = await aReview(placeId, user, { ...bare, reviewImages: 2 });
  const byGuest = await aReview(placeId, guest, { ...bare, reviewImages: 1 });
  await aReview(placeId, aUser(), { ...bare, characteristics: ALL_MARKED });
  await aReview(placeId, aGuest(), { ...bare, isFavorite: true });

  for (const [caller, own] of [
    [user, byUser],
    [guest, byGuest],
  ] as const) {
    const shown = (await reviewsOf(placeId, caller)).map((review) => ({
      id: review.id,
      isOwnReview: review.isOwnReview,
      reviewImages: review.reviewImages,
    }));
    assert.deepEqual(
      shown.sort((a, b) => b.reviewImages - a.reviewImages),
      [
        { id: byUser, isOwnReview: own === byUser, reviewImages: 2 },
        { id: byGuest, isOwnReview: own === byGuest, reviewImages: 1 },
      ],
    );
  }
});

test("a rated Review with Photos stays in placeReviews after deleteRating", async () => {
  const owner = aGuest();
  const placeId = await aPlace();
  const reviewId = await aReview(placeId, owner, {
    reviewText: undefined,
    reviewImages: 2,
  });

  const result = await deleteReview(reviewId, "deleteRating", owner);

  assert.equal(result.ratingCount, 0);
  const [review] = await reviewsOf(placeId, owner);
  assert.equal(review?.id, reviewId);
  assert.equal(review?.userRating, null);
  assert.equal(review?.reviewImages, 2);
});

// --- the first Photo is still uploading -----------------------------------

test("a first Photo still uploading doesn't bring a deleted Review back", async () => {
  for (const deleteOptions of ["deleteAll", "deleteReviewText"] as const) {
    const owner = aUser();
    const placeId = await aPlace();
    const reviewId = await aReview(placeId, owner, { rating: undefined });
    holdUploads = true;
    uploadCalls = 0;

    const uploading = upload(reviewId, owner);
    while (uploadCalls < 1) await sleep(5);
    await deleteReview(reviewId, deleteOptions, owner);
    assert.deepEqual(await reviewsOf(placeId, owner), [], deleteOptions);

    releaseUpload();
    await assert.rejects(
      uploading,
      withCode("INTERNAL_SERVER_ERROR"),
      deleteOptions,
    );
    assert.deepEqual(await reviewsOf(placeId, owner), [], deleteOptions);

    // The refused upload gave its lease back: the next one isn't held up.
    holdUploads = false;
    assert.deepEqual(await upload(reviewId, owner), {
      reviewImages: 1,
      photoNumbers: [1],
    });
  }
});

test("a first Photo whose upload starts right after deleteReview read the Review is not missed", async () => {
  const owner = aUser();
  const placeId = await aPlace();
  const reviewId = await aReview(placeId, owner);
  holdUploads = true;

  // The upload takes its lease between deleteReview's read and its write.
  let uploading: Promise<unknown> | undefined;
  const findOne = Interaction.findOne;
  Interaction.findOne = function (...args: unknown[]) {
    Interaction.findOne = findOne;
    return (async () => {
      const found = await Reflect.apply(findOne, Interaction, args);
      uploading = upload(reviewId, owner);
      while (uploadCalls < 1) await sleep(5);
      return found;
    })();
  } as unknown as typeof Interaction.findOne;
  try {
    await deleteReview(reviewId, "deleteAll", owner);
  } finally {
    Interaction.findOne = findOne;
  }

  releaseUpload();
  await assert.rejects(uploading!, withCode("INTERNAL_SERVER_ERROR"));
  assert.deepEqual(await reviewsOf(placeId, owner), []);
});

test("when the folder can't be deleted, the first Photo still uploading is counted after all", async () => {
  const owner = aUser();
  const placeId = await aPlace();
  const reviewId = await aReview(placeId, owner);
  holdUploads = true;
  failFolderDeletes = true;

  const uploading = upload(reviewId, owner);
  while (uploadCalls < 1) await sleep(5);
  await assert.rejects(
    deleteReview(reviewId, "deleteAll", owner),
    withCode("INTERNAL_SERVER_ERROR"),
  );

  releaseUpload();
  assert.deepEqual(await uploading, { reviewImages: 1, photoNumbers: [1] });
  const [review] = await reviewsOf(placeId, owner);
  assert.equal(review?.text, "nice");
});

test("a first Photo that times out after deleteAll still holds off the next upload", async () => {
  const owner = aUser();
  const placeId = await aPlace();
  const reviewId = await aReview(placeId, owner);
  holdUploads = true;

  const uploading = upload(reviewId, owner);
  while (uploadCalls < 1) await sleep(5);
  await deleteReview(reviewId, "deleteAll", owner);
  await assert.rejects(uploading, withCode("INTERNAL_SERVER_ERROR"));

  // Its file may still land as image_1, so nobody else may take that name.
  await assert.rejects(upload(reviewId, owner), withCode("UPLOAD_IN_PROGRESS"));

  // Once the late request is over, the name is free again.
  releaseUpload();
  await sleep(50);
  holdUploads = false;
  assert.deepEqual(await upload(reviewId, owner), {
    reviewImages: 1,
    photoNumbers: [1],
  });
});

test("a first Photo whose lease ran out before deleteAll isn't counted afterwards", async () => {
  const owner = aUser();
  const placeId = await aPlace();
  const reviewId = await aReview(placeId, owner);
  holdUploads = true;

  const uploading = upload(reviewId, owner);
  while (uploadCalls < 1) await sleep(5);
  await Interaction.updateOne(
    { _id: reviewId },
    { $set: { "photoUploadLease.until": new Date(Date.now() - 1) } },
  );
  await deleteReview(reviewId, "deleteAll", owner);

  releaseUpload();
  await assert.rejects(uploading, withCode("INTERNAL_SERVER_ERROR"));
  assert.deepEqual(await reviewsOf(placeId, owner), []);
});
