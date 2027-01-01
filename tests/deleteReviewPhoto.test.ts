/**
 * Removing one Photo of a Review, and what the other operations make of the gap
 * it leaves, against a throwaway mongod and a fake ImageKit bucket.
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
const { default: Interaction } = await import("../src/models/Interaction.js");
const { deleteReviewPhotoResolver } = await import(
  "../src/graphql/resolvers/deleteReviewPhotoResolver/deleteReviewPhotoResolver.js"
);
const { deleteReviewResolver } = await import(
  "../src/graphql/resolvers/deleteReviewResolver/deleteReviewResolver.js"
);
const { placeReviewsResolver } = await import(
  "../src/graphql/resolvers/placeReviewsResolver/placeReviewsResolver.js"
);
const { uploadReviewImageResolver } = await import(
  "../src/graphql/resolvers/uploadReviewImageResolver/uploadReviewImageResolver.js"
);

// --- fake ImageKit ---------------------------------------------------------

/** File path to file id. A file stored again under the same path is a new file. */
const bucket = new Map<string, string>();
let nextFileId = 1;
let imageKitCalls = 0;
/** Run before the named call takes effect; throw to fail it, wait to hold it. */
let before: Partial<
  Record<"upload" | "listFiles" | "deleteFile", () => Promise<void>>
> = {};

type FakeImageKit = {
  upload: (o: { fileName: string; folder: string }) => Promise<{
    filePath: string;
  }>;
  listFiles: (o: { path: string }) => Promise<object[]>;
  deleteFile: (fileId: string) => Promise<void>;
  deleteFolder: (path: string) => Promise<void>;
};
const fakeImageKit = ImageKit.prototype as unknown as FakeImageKit;

fakeImageKit.upload = async ({ folder, fileName }) => {
  imageKitCalls++;
  await before.upload?.();
  const filePath = `/${folder}/${fileName}`;
  bucket.set(filePath, `file-${nextFileId++}`);
  return { filePath };
};
fakeImageKit.listFiles = async ({ path }) => {
  imageKitCalls++;
  await before.listFiles?.();
  const folder = `/${path.replace(/^\//, "")}/`;
  return [...bucket]
    .filter(([filePath]) => filePath.startsWith(folder))
    .map(([filePath, fileId]) => ({
      type: "file",
      name: filePath.slice(folder.length),
      filePath,
      fileId,
    }));
};
fakeImageKit.deleteFile = async (fileId) => {
  imageKitCalls++;
  await before.deleteFile?.();
  for (const [filePath, id] of bucket) {
    if (id === fileId) bucket.delete(filePath);
  }
};
fakeImageKit.deleteFolder = async (path) => {
  imageKitCalls++;
  for (const filePath of bucket.keys()) {
    if (filePath.startsWith(`/${path}/`)) bucket.delete(filePath);
  }
};

/** Holds a fake call until `release`; `reached` resolves once it is waiting. */
function gate() {
  let release = () => {};
  let arrive = () => {};
  const released = new Promise<void>((r) => (release = r));
  const reached = new Promise<void>((r) => (arrive = r));
  const wait = () => {
    arrive();
    return released;
  };
  return { wait, reached, release };
}

/** An assert.rejects validator for the code the client sees, after formatError. */
const withCode = (code: string) => (error: unknown) => {
  assert.equal(clientCode(error), code);
  return true;
};

useThrowawayMongod();

beforeEach(async () => {
  bucket.clear();
  before = {};
  imageKitCalls = 0;
  await Interaction.deleteMany({});
});

// --- helpers ---------------------------------------------------------------

type Owner = { userId: mongoose.Types.ObjectId } | { guestId: string };
interface Review {
  reviewId: string;
  placeId: string;
  owner: Owner;
}

const aUser = (): Owner => ({ userId: new mongoose.Types.ObjectId() });
const aGuest = (): Owner => ({ guestId: crypto.randomUUID() });

function contextOf(owner: Owner): TestContext {
  if ("userId" in owner) {
    return { user: { id: owner.userId.toString() } as Partial<IUser> };
  }
  const identity = { guestId: owner.guestId } as IGuestIdentity;
  return { guest: { status: "valid", identity } };
}

/** A Review with image_1 .. image_<photos> stored, as before any removal. */
async function aReview(photos: number, fields: object = {}, owner = aUser()) {
  const placeId = new mongoose.Types.ObjectId().toString();
  const { id } = await Interaction.create({
    ...owner,
    placeId,
    reviewText: "nice",
    reviewImages: photos,
    ...fields,
  });
  const review: Review = { reviewId: id as string, placeId, owner };
  for (let n = 1; n <= photos; n++) {
    bucket.set(pathOf(review, n), `file-${nextFileId++}`);
  }
  return review;
}

const pathOf = (r: Review, n: number) =>
  `/3welle/review-images/${r.placeId}/${r.reviewId}/image_${n}.jpg`;

/** The names of the Review's stored files. */
const filesOf = (r: Review) =>
  [...bucket.keys()]
    .filter((path) => path.includes(r.reviewId))
    .map((path) => path.slice(path.lastIndexOf("/") + 1))
    .sort();

const removePhoto = (r: Review, photoNumber: number, owner = r.owner) =>
  callResolver(
    deleteReviewPhotoResolver,
    { reviewId: r.reviewId, photoNumber },
    contextOf(owner),
  );

const png = (
  await sharp({
    create: { width: 8, height: 8, channels: 3, background: "#888" },
  })
    .png()
    .toBuffer()
).toString("base64");

const upload = (r: Review) =>
  callResolver(
    uploadReviewImageResolver,
    { reviewId: r.reviewId, fileBuffer: png },
    contextOf(r.owner),
  );

const deleteReview = (r: Review) =>
  callResolver(
    deleteReviewResolver,
    { reviewId: r.reviewId, deleteOptions: "deleteReviewText" },
    contextOf(r.owner),
  );

/** The Review's Photos as placeReviews shows them; undefined if it isn't shown. */
async function shown(r: Review) {
  const { reviews } = await callResolver(placeReviewsResolver, {
    placeId: r.placeId,
  });
  const review = reviews.find(({ id }) => id === r.reviewId);
  return (
    review && {
      photoNumbers: review.photoNumbers,
      reviewImages: review.reviewImages,
    }
  );
}

// --- the gap a removal leaves ----------------------------------------------

test("removing Photo 2 of 3 deletes image_2.jpg only, and the next upload is image_4.jpg", async () => {
  const review = await aReview(3);

  assert.deepEqual(await removePhoto(review, 2), {
    reviewId: review.reviewId,
    photoNumbers: [1, 3],
  });
  assert.deepEqual(filesOf(review), ["image_1.jpg", "image_3.jpg"]);
  assert.deepEqual(await shown(review), {
    photoNumbers: [1, 3],
    reviewImages: 3,
  });

  assert.deepEqual(await upload(review), {
    reviewImages: 4,
    photoNumbers: [1, 3, 4],
  });
  assert.deepEqual(filesOf(review), [
    "image_1.jpg",
    "image_3.jpg",
    "image_4.jpg",
  ]);
});

test("10 Photos, one removed: one more upload is accepted, a second one is refused", async () => {
  const review = await aReview(10);
  await removePhoto(review, 4);

  assert.deepEqual(await upload(review), {
    reviewImages: 11,
    photoNumbers: [1, 2, 3, 5, 6, 7, 8, 9, 10, 11],
  });
  await assert.rejects(upload(review), withCode("IMAGE_LIMIT_REACHED"));
});

test("reviewImages is the highest number still there", async () => {
  const review = await aReview(3);

  await removePhoto(review, 3);

  assert.deepEqual(await shown(review), {
    photoNumbers: [1, 2],
    reviewImages: 2,
  });
  // The removed number isn't used again, even when it was the last.
  assert.equal((await upload(review)).reviewImages, 4);
});

test("a Review stored before removals existed has every Photo up to its count", async () => {
  const review = await aReview(3);
  const stored = await Interaction.findById(review.reviewId).lean();
  assert.ok(stored && !("removedPhotoNumbers" in stored));
  assert.deepEqual((await shown(review))?.photoNumbers, [1, 2, 3]);

  const uncounted = await aReview(0);
  await Interaction.updateOne(
    { _id: uncounted.reviewId },
    { $unset: { reviewImages: "" } },
  );
  assert.deepEqual(await shown(uncounted), {
    photoNumbers: [],
    reviewImages: 0,
  });
});

test("a Review without Rating and text leaves placeReviews with its last Photo", async () => {
  const review = await aReview(2, { reviewText: undefined });

  await removePhoto(review, 1);
  assert.deepEqual((await shown(review))?.photoNumbers, [2]);
  await removePhoto(review, 2);

  assert.equal(await shown(review), undefined);
});

test("deleteReview after a removal starts the numbers over", async () => {
  for (const removed of [[2], [1, 2, 3]]) {
    const review = await aReview(3);
    for (const number of removed) await removePhoto(review, number);

    await deleteReview(review);

    assert.deepEqual(await upload(review), {
      reviewImages: 1,
      photoNumbers: [1],
    });
    assert.deepEqual((await shown(review))?.photoNumbers, [1]);
  }
});

// --- who may remove what ---------------------------------------------------

test("a User and a Guest remove their own Photos, nobody else's", async () => {
  for (const owner of [aUser(), aGuest()]) {
    const review = await aReview(2, {}, owner);

    for (const stranger of [aUser(), aGuest()]) {
      await assert.rejects(
        removePhoto(review, 1, stranger),
        withCode("NOT_FOUND"),
      );
    }
    await assert.rejects(
      callResolver(deleteReviewPhotoResolver, {
        reviewId: review.reviewId,
        photoNumber: 1,
      }),
      withCode("UNAUTHENTICATED"),
    );
    assert.equal(imageKitCalls, 0);
    assert.deepEqual((await shown(review))?.photoNumbers, [1, 2]);

    assert.deepEqual((await removePhoto(review, 1)).photoNumbers, [2]);
    imageKitCalls = 0;
  }
});

test("a number that never existed is BAD_USER_INPUT", async () => {
  const review = await aReview(2);

  for (const number of [-1, 0, 3]) {
    await assert.rejects(
      removePhoto(review, number),
      withCode("BAD_USER_INPUT"),
    );
  }
  assert.equal(imageKitCalls, 0);
});

// --- failures and retries --------------------------------------------------

test("a failed ImageKit call leaves the Photo, and asking again removes it", async () => {
  for (const call of ["listFiles", "deleteFile"] as const) {
    const review = await aReview(2);
    before[call] = async () => {
      throw { message: "Internal server error" };
    };

    await assert.rejects(
      removePhoto(review, 1),
      withCode("INTERNAL_SERVER_ERROR"),
    );
    assert.deepEqual((await shown(review))?.photoNumbers, [1, 2], call);

    // The failure gave the lease back: the retry isn't held up.
    before = {};
    assert.deepEqual((await removePhoto(review, 1)).photoNumbers, [2], call);
    assert.deepEqual(filesOf(review), ["image_2.jpg"]);
  }
});

test("an ImageKit call that never answers ends with an error and frees the Review", async () => {
  const review = await aReview(2);
  before.listFiles = () => new Promise(() => {});

  await assert.rejects(
    removePhoto(review, 1),
    withCode("INTERNAL_SERVER_ERROR"),
  );

  before = {};
  assert.deepEqual((await removePhoto(review, 1)).photoNumbers, [2]);
});

test("a file already gone counts as deleted", async () => {
  const review = await aReview(2);
  bucket.delete(pathOf(review, 1));

  assert.deepEqual((await removePhoto(review, 1)).photoNumbers, [2]);
});

test("an id in capitals removes the file too", async () => {
  const review = await aReview(2);

  await removePhoto({ ...review, reviewId: review.reviewId.toUpperCase() }, 1);

  assert.deepEqual(filesOf(review), ["image_2.jpg"]);
});

test("a repeated removal succeeds without calling ImageKit, also during an upload", async () => {
  const review = await aReview(3);
  await removePhoto(review, 2);
  imageKitCalls = 0;

  assert.deepEqual((await removePhoto(review, 2)).photoNumbers, [1, 3]);
  assert.equal(imageKitCalls, 0);

  const held = gate();
  before.upload = held.wait;
  const uploading = upload(review);
  await held.reached;
  assert.deepEqual((await removePhoto(review, 2)).photoNumbers, [1, 3]);
  held.release();
  await uploading;
});

// --- the lease -------------------------------------------------------------

test("a removal during an upload is refused, and the upload is counted", async () => {
  const review = await aReview(2);
  const held = gate();
  before.upload = held.wait;
  const uploading = upload(review);
  await held.reached;

  await assert.rejects(removePhoto(review, 1), withCode("UPLOAD_IN_PROGRESS"));

  held.release();
  assert.deepEqual((await uploading).photoNumbers, [1, 2, 3]);
});

test("an upload or another removal during a removal is refused", async () => {
  const review = await aReview(3);
  const held = gate();
  before.deleteFile = held.wait;
  const removing = removePhoto(review, 1);
  await held.reached;

  await assert.rejects(upload(review), withCode("UPLOAD_IN_PROGRESS"));
  await assert.rejects(removePhoto(review, 2), withCode("UPLOAD_IN_PROGRESS"));

  held.release();
  assert.deepEqual((await removing).photoNumbers, [2, 3]);
});

test("deleteReview and a new upload in the middle of a removal: the new Photo isn't marked as removed", async () => {
  const review = await aReview(1);
  const held = gate();
  before.deleteFile = held.wait;
  const removing = removePhoto(review, 1);
  await held.reached;

  await deleteReview(review);
  // The removal still holds the lease, so its number can't be taken yet.
  await assert.rejects(upload(review), withCode("UPLOAD_IN_PROGRESS"));
  // Then the lease runs out with the removal still waiting for ImageKit.
  await Interaction.updateOne(
    { _id: review.reviewId },
    { $set: { "photoUploadLease.until": new Date(Date.now() - 1) } },
  );
  assert.deepEqual((await upload(review)).photoNumbers, [1]);

  held.release();
  await assert.rejects(removing, withCode("INTERNAL_SERVER_ERROR"));
  assert.deepEqual((await shown(review))?.photoNumbers, [1]);
  assert.deepEqual(filesOf(review), ["image_1.jpg"]);
});

test("a removal overtaken by deleteReview writes nothing and frees the Review", async () => {
  const review = await aReview(2);
  const held = gate();
  before.deleteFile = held.wait;
  const removing = removePhoto(review, 1);
  await held.reached;

  await deleteReview(review);
  held.release();
  await assert.rejects(removing, withCode("INTERNAL_SERVER_ERROR"));

  assert.deepEqual((await upload(review)).photoNumbers, [1]);
});

test("a removal whose lease was taken over leaves the new holder's lease alone", async () => {
  const review = await aReview(2);
  const held = gate();
  before.deleteFile = held.wait;
  const removing = removePhoto(review, 1);
  await held.reached;
  const until = new Date(Date.now() + 60_000);
  await Interaction.updateOne(
    { _id: review.reviewId },
    { $set: { photoUploadLease: { token: "later", until } } },
  );

  held.release();
  await assert.rejects(removing, withCode("INTERNAL_SERVER_ERROR"));

  await assert.rejects(upload(review), withCode("UPLOAD_IN_PROGRESS"));
});
