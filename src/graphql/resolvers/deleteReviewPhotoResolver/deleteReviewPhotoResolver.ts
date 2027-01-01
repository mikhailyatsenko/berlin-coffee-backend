import { randomUUID } from "node:crypto";
import { appError, badInput, notFound } from "../../errors.js";
import Interaction from "../../../models/Interaction.js";
import {
  deleteImageKitFile,
  reviewPhotoFolder,
} from "../../../utils/imagekit.js";
import {
  holdsUploadLease,
  noLiveUploadLease,
  photoNumbersOf,
  releaseUploadLease,
  uploadDeadline,
  uploadLeaseUntil,
} from "../../../utils/reviewPhotos.js";
import { resolveReviewActor } from "../../../utils/reviewActor.js";
import type { MutationResolvers } from "../../generated/types.js";

/**
 * Removes one Photo of the caller's own Review. The other files keep their
 * names, so the removed number stays as a gap (see utils/reviewPhotos.ts).
 *
 * The file goes first and the number is written after it, so a failed ImageKit
 * call leaves the Photo as it was. Asking again finishes the job, also after a
 * crash between the two: an absent file counts as deleted.
 *
 * It holds the upload lease meanwhile. Without it, a deleteReview followed by
 * an upload could put a new file under this number between the two steps, and
 * the new Photo would be marked as removed.
 */
export const deleteReviewPhotoResolver: MutationResolvers["deleteReviewPhoto"] =
  async (_parent, { reviewId, photoNumber }, { user, guest }) => {
    const actor = await resolveReviewActor(user, guest, {});
    const own = { _id: reviewId, ...actor.owner };
    const noSuchPhoto = () => badInput("This review has no such photo");

    if (photoNumber < 1) throw noSuchPhoto();

    // One update takes the lease, and only for a Photo that is there.
    const now = new Date();
    const token = randomUUID();
    const leased = await Interaction.findOneAndUpdate(
      {
        ...own,
        reviewImages: { $gte: photoNumber },
        removedPhotoNumbers: { $ne: photoNumber },
        ...noLiveUploadLease(now),
      },
      { $set: { photoUploadLease: { token, until: uploadLeaseUntil(now) } } },
      { new: true },
    ).lean();

    if (!leased) {
      const current = await Interaction.findOne(own)
        .select("reviewImages removedPhotoNumbers")
        .lean();

      // Someone else's Review reads as a missing one, so ids don't leak.
      if (!current) throw notFound("Review not found");
      if (photoNumber > (current.reviewImages ?? 0)) throw noSuchPhoto();

      const photoNumbers = photoNumbersOf(current);
      if (!photoNumbers.includes(photoNumber)) {
        return { reviewId, photoNumbers };
      }
      throw appError(
        "UPLOAD_IN_PROGRESS",
        "Another photo of this review is still being uploaded or removed",
      );
    }

    try {
      // The stored id, not the argument: Mongo finds the Review by an id in
      // capitals too, but the folder wouldn't be found, as if the file was gone.
      const folder = reviewPhotoFolder(
        leased.placeId.toString(),
        leased._id.toString(),
      );
      await deleteImageKitFile(
        `/${folder}/image_${photoNumber}.jpg`,
        uploadDeadline(now),
      );

      const removed = await Interaction.findOneAndUpdate(
        { _id: reviewId, ...holdsUploadLease(token, new Date()) },
        {
          $addToSet: { removedPhotoNumbers: photoNumber },
          $unset: { photoUploadLease: "" },
        },
        { new: true },
      ).lean();
      if (!removed) {
        throw new Error(
          `Photo ${photoNumber} of review ${reviewId} was deleted but not marked as removed: its lease was lost`,
        );
      }

      return { reviewId, photoNumbers: photoNumbersOf(removed) };
    } catch (error) {
      await releaseUploadLease(reviewId, token);
      throw error;
    }
  };
