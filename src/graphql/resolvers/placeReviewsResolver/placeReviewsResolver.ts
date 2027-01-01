import Interaction from "../../../models/Interaction.js";
import User from "../../../models/User.js";
import Place from "../../../models/Place.js";
import type { QueryResolvers, Review } from "../../generated/types.js";
import { markedCharacteristics } from "../../../utils/markedCharacteristics.js";
import { photoNumbersOf } from "../../../utils/reviewPhotos.js";

interface UserMap {
  [key: string]: {
    name: string;
    avatar?: string | null;
  };
}

export const placeReviewsResolver: QueryResolvers["placeReviews"] = async (
  _parent,
  { placeId },
  context,
) => {
  // A guest owns a review through the secret it proved on the way in, exactly
  // as an account owns one through its cookie.
  const ownGuestId =
    context.guest?.status === "valid" ? context.guest.identity.guestId : null;

  // A list of Ratings, Review texts and Photos: one with only Characteristics or
  // a Favorite is left out.
  const interactions = (
    await Interaction.find({ placeId }).sort({ date: -1 }).lean()
  ).filter(
    (interaction) =>
      interaction.reviewText ||
      interaction.rating ||
      photoNumbersOf(interaction).length > 0,
  );
  const userIds = interactions
    .map((interaction) => interaction.userId)
    .filter(Boolean);
  const users = await User.find({ _id: { $in: userIds } }).lean();

  const userMap: UserMap = users.reduce((acc: UserMap, user) => {
    acc[user._id.toString()] = {
      name: user.displayName,
      avatar: user?.avatar,
    };
    return acc;
  }, {});
  const reviews = interactions.map((interaction): Review => {
    // Guest reviews carry no userId and have no User document behind them.
    const userId = interaction.userId?.toString() ?? null;
    const photoNumbers = photoNumbersOf(interaction);

    return {
      id: interaction._id.toString(),
      text: interaction.reviewText || null,
      userId,
      userName: interaction.isGoogleReview
        ? "Google Maps User"
        : userId
          ? userMap[userId]?.name || "Unknown User"
          : "Anonymous User",
      userAvatar: userId ? userMap[userId]?.avatar || null : null,
      placeId,
      createdAt: interaction.date.toISOString(),
      isOwnReview: userId
        ? Boolean(context.user) && userId === context.user?.id
        : Boolean(ownGuestId) && interaction.guestId === ownGuestId,
      userRating: interaction.rating || null,
      reviewImages: photoNumbers.at(-1) ?? 0,
      photoNumbers,
      isGoogleReview: interaction.isGoogleReview || false,
      characteristics: markedCharacteristics(interaction.characteristics),
    };
  });

  return {
    id: placeId,
    reviews,
  };
};
