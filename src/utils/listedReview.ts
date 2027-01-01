import type { IInteraction } from "../models/Interaction.js";
import { photoNumbersOf } from "./reviewPhotos.js";

/**
 * Whether a list of Reviews (a Place's, or a User's own) shows this one: it has
 * a Rating, Review text or a Photo that is there. One with only Characteristics
 * or a Favorite is left out.
 */
export function isListedReview(
  interaction: Pick<
    IInteraction,
    "rating" | "reviewText" | "reviewImages" | "removedPhotoNumbers"
  >,
): boolean {
  return Boolean(
    interaction.reviewText ||
      interaction.rating ||
      photoNumbersOf(interaction).length > 0,
  );
}
