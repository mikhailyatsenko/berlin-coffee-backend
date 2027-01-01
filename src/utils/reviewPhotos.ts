import { config } from "../config/config.js";
import Interaction from "../models/Interaction.js";

/**
 * Which Photos a Review has, and the lease under which they change.
 *
 * `reviewImages` is the number of the last file stored, `removedPhotoNumbers`
 * the ones up to it that were removed since. An upload never takes a removed
 * number, so the address of `image_2.jpg` doesn't come to mean another Photo;
 * the numbers start over only when deleteReview clears them all, or past a
 * count the repair script had to cut. Every number in the list is unique and at most
 * `reviewImages`, which lets the two be subtracted.
 */
interface StoredPhotos {
  reviewImages?: number | null;
  removedPhotoNumbers?: number[] | null;
}

/** The numbers of the Photos that are there, ascending. */
export function photoNumbersOf({
  reviewImages,
  removedPhotoNumbers,
}: StoredPhotos): number[] {
  const removed = new Set(removedPhotoNumbers);
  return Array.from({ length: reviewImages ?? 0 }, (_, i) => i + 1).filter(
    (number) => !removed.has(number),
  );
}

/** Matches a Review with fewer than `max` Photos there, removed ones not counted. */
export function fewerPhotosThan(max: number) {
  return {
    $expr: {
      $lt: [
        {
          $subtract: [
            { $ifNull: ["$reviewImages", 0] },
            { $size: { $ifNull: ["$removedPhotoNumbers", []] } },
          ],
        },
        max,
      ],
    },
  };
}

/**
 * Matches a Review whose last stored file has this number. A document that
 * never had `reviewImages` written (pre-dates the schema default, or was
 * inserted by something that skipped it) has no field for Mongo to compare
 * against, even though the Mongoose default and the JS-side `?? 0` both treat
 * it as 0.
 */
export function reviewImagesEquals(value: number) {
  return value === 0
    ? { $or: [{ reviewImages: 0 }, { reviewImages: { $exists: false } }] }
    : { reviewImages: value };
}

/**
 * What the lease outlasts the upload deadline by. The rate-limit wait and the
 * sharp resize run before the deadline, not after it, so the margin only has
 * to cover the one Mongo write that follows the ImageKit call: the commit, the
 * hold on an abandoned upload, or a removed Photo's number. 15 s is ample for
 * that even under load.
 * For scale, measured 2026-09-26 on an Apple M2: resizing near-limit inputs
 * (a 1.4 MB noisy 1440px WebP, a 2.9 MB PNG, a 16000px flat PNG) took 0.1–0.8 s.
 */
const LEASE_MARGIN_MS = 15_000;

/** When the holder of a lease taken at `now` stops waiting for ImageKit. */
export function uploadDeadline(now: Date): Date {
  return new Date(now.getTime() + config.photoUploadTimeoutMs);
}

/**
 * When a lease taken at `now` runs out. deleteReview holds its fence to the
 * same horizon, so the fence always outlasts any upload lease taken before it.
 */
export function uploadLeaseUntil(now: Date): Date {
  return new Date(uploadDeadline(now).getTime() + LEASE_MARGIN_MS);
}

/**
 * Matches a Review that no upload, no removal of a Photo and no deleteReview
 * fence holds at `now`.
 */
export function noLiveUploadLease(now: Date) {
  return {
    $or: [
      { "photoUploadLease.until": { $exists: false } },
      { "photoUploadLease.until": { $lte: now } },
    ],
  };
}

/**
 * Matches a Review whose lease `token` is still good for writing its Photos at
 * `now`: nobody took it over, deleteReview didn't clear the Photos under it
 * (`cancelled`), and it hasn't run out: deleteReview passes by one that has.
 */
export function holdsUploadLease(token: string, now: Date) {
  return {
    "photoUploadLease.token": token,
    "photoUploadLease.cancelled": { $ne: true },
    "photoUploadLease.until": { $gt: now },
  };
}

/** Gives the lease `token` back, if it is still the one in place. Never throws. */
export async function releaseUploadLease(reviewId: string, token: string) {
  try {
    await Interaction.updateOne(
      { _id: reviewId, "photoUploadLease.token": token },
      { $unset: { photoUploadLease: "" } },
    );
  } catch (error) {
    // The lease expires by itself; this only saves the next holder the wait.
    console.error("Error releasing review image lease:", error);
  }
}
