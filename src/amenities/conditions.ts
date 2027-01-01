/**
 * What a Place's stored Amenities say about it, as MongoDB expressions.
 * hasAllAmenities is the one condition behind the `additionalInfo` argument,
 * the Shortlists, the Collections and shortlistIds; hasAllFeatures is the one
 * behind `featureIds`.
 */
import type mongoose from "mongoose";
import { findFeature } from "./features.js";
import { SHORTLISTS } from "./shortlists.js";
import { amenitySpellings } from "./synonyms.js";

/**
 * Динамически ищет Amenity в ЛЮБОЙ категории additionalInfo.
 * Структура additionalInfo:
 * {
 *   "Category 1": [ { "Amenity 1": true }, { "Amenity 2": true } ],
 *   "Category 2": [ { "Amenity 3": true } ],
 *   ...
 * }
 *
 * - конвертируем additionalInfo в массив пар { k, v } через $objectToArray
 * - проходим по всем категориям (v - массив объектов)
 * - внутри каждой категории ищем элемент, где поле с этим написанием === true
 */
function hasAmenity(spelling: string) {
  return {
    $gt: [
      {
        $size: {
          $ifNull: [
            {
              $filter: {
                input: { $objectToArray: "$properties.additionalInfo" },
                as: "category",
                cond: {
                  $gt: [
                    {
                      $size: {
                        $ifNull: [
                          {
                            $filter: {
                              input: "$$category.v",
                              as: "item",
                              cond: {
                                $eq: [
                                  {
                                    $getField: {
                                      field: spelling,
                                      input: "$$item",
                                    },
                                  },
                                  true,
                                ],
                              },
                            },
                          },
                          [],
                        ],
                      },
                    },
                    0,
                  ],
                },
              },
            },
            [],
          ],
        },
      },
      0,
    ],
  };
}

/** True when the Place has every Amenity in `names`, each through any of its spellings. */
export function hasAllAmenities(names: readonly string[]) {
  return {
    $and: names.map((name) => ({
      $or: amenitySpellings(name).map(hasAmenity),
    })),
  };
}

/** True when the Place has every Feature in `ids`; an unknown id is a Feature no Place has. */
export function hasAllFeatures(ids: readonly string[]) {
  return {
    $and: [...new Set(ids)].map((id) => {
      const feature = findFeature(id);
      return feature ? { $or: feature.amenities.map(hasAmenity) } : false;
    }),
  };
}

/**
 * Adds shortlistIds: the Shortlists whose Amenities the Place has, in Shortlist
 * order. Goes before the projection that drops additionalInfo, and after
 * `$limit`, so that only the Places returned are looked at;
 * nearbyPlaces, which chooses by it, runs it on every Place within reach.
 */
export const SHORTLIST_IDS_STAGE: mongoose.PipelineStage.AddFields = {
  $addFields: {
    shortlistIds: {
      $concatArrays: SHORTLISTS.map(({ id, amenities }) => ({
        $cond: [hasAllAmenities(amenities), [id], []],
      })),
    },
  },
};
