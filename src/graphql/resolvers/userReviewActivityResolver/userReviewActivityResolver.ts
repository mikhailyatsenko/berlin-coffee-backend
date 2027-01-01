import Interaction from "../../../models/Interaction.js";
import Place, { type IPlace } from "../../../models/Place.js";
import { isListedReview } from "../../../utils/listedReview.js";
import { markedCharacteristics } from "../../../utils/markedCharacteristics.js";
import {
  placeStatsStages,
  type PlaceStats,
} from "../../../utils/placeStats.js";
import { photoNumbersOf } from "../../../utils/reviewPhotos.js";
import { requireUser } from "../../context.js";
import type {
  QueryResolvers,
  UserReviewActivity,
} from "../../generated/types.js";

type ReviewedPlace = Pick<IPlace, "_id"> &
  PlaceStats & {
    properties: Pick<
      IPlace["properties"],
      "name" | "address" | "image" | "neighborhood"
    >;
  };

export const userReviewActivityResolver: QueryResolvers["userReviewActivity"] =
  async (_parent, _args, context) => {
    const user = requireUser(context);

    const reviews = (
      await Interaction.find({ userId: user._id }).sort({ date: -1 }).lean()
    ).filter(isListedReview);

    // Closed Places too: a person's Reviews of them stay theirs.
    const places = await Place.aggregate<ReviewedPlace>([
      { $match: { _id: { $in: reviews.map((review) => review.placeId) } } },
      ...placeStatsStages(),
      {
        $project: {
          "properties.name": 1,
          "properties.address": 1,
          "properties.image": 1,
          "properties.neighborhood": 1,
          averageRating: 1,
          ratingCount: 1,
        },
      },
    ]);
    const placeById = new Map(
      places.map((place) => [place._id.toString(), place]),
    );

    return reviews.flatMap((review): UserReviewActivity[] => {
      const place = placeById.get(String(review.placeId));
      // The Place no longer exists.
      if (!place) return [];

      return [
        {
          id: review._id.toString(),
          rating: review.rating || null,
          reviewText: review.reviewText || null,
          photoNumbers: photoNumbersOf(review),
          characteristics: markedCharacteristics(review.characteristics),
          createdAt: review.date.toISOString(),
          placeId: place._id.toString(),
          placeName: place.properties.name,
          placeAddress: place.properties.address || "",
          placeImage: place.properties.image || "",
          placeNeighborhood: place.properties.neighborhood || null,
          averageRating: place.ratingCount ? place.averageRating : null,
          ratingCount: place.ratingCount,
        },
      ];
    });
  };
