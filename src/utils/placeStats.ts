import mongoose from "mongoose";
import Interaction from "../models/Interaction.js";

/**
 * A Place's Average rating and Rating count, computed from its Interactions on
 * every read (nothing is stored on the Place). The only code that aggregates
 * Ratings: every query and mutation returning them goes through here, so one
 * Place shows the same numbers whichever of them loaded it.
 */
export interface PlaceStats {
  /** The mean of the Place's Ratings, Google reviews included, rounded half up to one decimal; 0 without Ratings. */
  averageRating: number;
  ratingCount: number;
}

/**
 * The Weighted rating counts every Place as if it also had this many Ratings of
 * this value, so that a few fives don't beat many Ratings that are nearly as
 * good. 4.5 is about the mean of all Ratings (December 2026). Constants, not
 * computed from the data: the order of Places must not depend on Filters or
 * shift with every Rating.
 */
const ASSUMED_RATING_COUNT = 5;
const ASSUMED_RATING = 4.5;

/**
 * Runs over one Place's Interactions and yields its stats, plus the mean
 * before rounding and the Weighted rating, or nothing when it has no Ratings.
 * A Review without a Rating, and the empty document `deleteAll` leaves, don't
 * count.
 *
 * The rounding is done in integers from the sum and count: `$round` rounds
 * half to even, and a float mean such as 4.15 can land on either side of .x5.
 * round(10 · sum / n) half up = floor((20 · sum + n) / 2n).
 */
const statsOfInteractions: mongoose.PipelineStage.FacetPipelineStage[] = [
  { $match: { rating: { $exists: true, $ne: null } } },
  {
    $group: {
      _id: null,
      ratingSum: { $sum: "$rating" },
      ratingCount: { $sum: 1 },
    },
  },
  {
    $project: {
      _id: 0,
      ratingCount: 1,
      unroundedAverageRating: { $divide: ["$ratingSum", "$ratingCount"] },
      weightedRating: {
        $divide: [
          { $add: ["$ratingSum", ASSUMED_RATING_COUNT * ASSUMED_RATING] },
          { $add: ["$ratingCount", ASSUMED_RATING_COUNT] },
        ],
      },
      averageRating: {
        $divide: [
          {
            $floor: {
              $divide: [
                { $add: [{ $multiply: ["$ratingSum", 20] }, "$ratingCount"] },
                { $multiply: ["$ratingCount", 2] },
              ],
            },
          },
          10,
        ],
      },
    },
  },
];

/**
 * Pipeline stages that add `averageRating` and `ratingCount` to each document,
 * for queries over many Places, whose `_id` is the Place's id.
 *
 * They also add two numbers to project away (`WITHOUT_INTERNAL_STATS`) before
 * returning:
 * - `unroundedAverageRating`, for a `minRating` threshold: a Place at 3.96
 *   shows 4.0 but stays under `minRating: 4`, so a Shortlist's total and
 *   `filteredPlaces` agree;
 * - `weightedRating`, for `BEST_RATED_FIRST`; 0 without Ratings, which puts
 *   such a Place last.
 */
export function placeStatsStages(): mongoose.PipelineStage[] {
  return [
    {
      $lookup: {
        from: "interactions",
        localField: "_id",
        foreignField: "placeId",
        pipeline: statsOfInteractions,
        as: "placeStats",
      },
    },
    {
      $addFields: {
        averageRating: {
          $ifNull: [{ $arrayElemAt: ["$placeStats.averageRating", 0] }, 0],
        },
        ratingCount: {
          $ifNull: [{ $arrayElemAt: ["$placeStats.ratingCount", 0] }, 0],
        },
        unroundedAverageRating: {
          $ifNull: [
            { $arrayElemAt: ["$placeStats.unroundedAverageRating", 0] },
            0,
          ],
        },
        weightedRating: {
          $ifNull: [{ $arrayElemAt: ["$placeStats.weightedRating", 0] }, 0],
        },
      },
    },
    { $project: { placeStats: 0 } },
  ];
}

/**
 * The Best-rated order, shared by `places`, `filteredPlaces`, Shortlists and
 * Collections; goes after `placeStatsStages`. `_id` last, so that pages of Places equal in everything
 * else neither repeat nor skip any.
 */
export const BEST_RATED_FIRST: mongoose.PipelineStage.Sort = {
  $sort: {
    weightedRating: -1,
    ratingCount: -1,
    "properties.name": 1,
    _id: 1,
  },
};

/** For a `$project`: drops the stats that are not for the caller. */
export const WITHOUT_INTERNAL_STATS = {
  unroundedAverageRating: 0,
  weightedRating: 0,
} as const;

/** The stats of one Place, for mutations that return them after a write. */
export async function getPlaceStats(
  placeId: string | mongoose.Types.ObjectId,
): Promise<PlaceStats> {
  const [stats] = await Interaction.aggregate<PlaceStats>([
    { $match: { placeId: new mongoose.Types.ObjectId(placeId) } },
    ...statsOfInteractions,
    { $project: WITHOUT_INTERNAL_STATS },
  ]);
  return stats ?? { averageRating: 0, ratingCount: 0 };
}
