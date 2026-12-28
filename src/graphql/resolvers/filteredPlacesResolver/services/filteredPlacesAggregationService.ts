import type { Characteristic, ShortlistId } from "../../../generated/types.js";
import Place, { VISIBLE_PLACE_MATCH, type IOpeningHour } from "../../../../models/Place.js";
import mongoose from "mongoose";
import { placeStatsStages, type PlaceStats } from "../../../../utils/placeStats.js";
import { ActorRef, ownInteractionCond } from "../../../../utils/reviewActor.js";
import { amenitySpellings } from "../../../../amenities/synonyms.js";
import { findFeature, type StoredAmenities } from "../../../../amenities/features.js";
import { SHORTLISTS } from "../../../../amenities/shortlists.js";

export interface PlaceWithStats extends PlaceStats {
    _id: mongoose.Types.ObjectId;
    type: string;
    geometry: {
        type: string;
        coordinates: [number, number];
    };
    properties: {
        name: string;
        slug: string;
        description: string;
        address: string;
        image: string;
        instagram: string;
        googleId?: string | null;
        neighborhood?: string;
        /** Only with `withDetails`. */
        additionalInfo?: StoredAmenities | null;
        /** Only with `withDetails`. */
        openingHours?: IOpeningHour[] | null;
    };
    favoriteCount: number;
    isFavorite: boolean;
    /** The Shortlists whose Amenities the Place has, in Shortlist order. */
    shortlistIds: ShortlistId[];
    /** The caller's own Review of the Place, absent when they have none. */
    ownReview?: {
        rating?: number | null;
        characteristics?: Partial<Record<Characteristic, boolean>> | null;
    };
}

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
function hasAllAmenities(names: readonly string[]) {
    return {
        $and: names.map((name) => ({
            $or: amenitySpellings(name).map(hasAmenity),
        })),
    };
}

/** True when the Place has every Feature in `ids`; an unknown id is a Feature no Place has. */
function hasAllFeatures(ids: readonly string[]) {
    return {
        $and: [...new Set(ids)].map((id) => {
            const feature = findFeature(id);
            return feature ? { $or: feature.amenities.map(hasAmenity) } : false;
        }),
    };
}

export interface FilteredPlacesOptions {
    /** Ids from the Feature catalogue; a Place must have every one. */
    featureIds?: readonly string[];
    /** Best first: Average rating, then Rating count, then name. */
    sortByRating?: boolean;
    /** Caps the returned places; `total` still counts every match. */
    limit?: number;
    /** Only these Places; an empty list matches none. */
    placeIds?: readonly mongoose.Types.ObjectId[];
    /** Keeps the Amenities and opening hours, which lists leave out to stay small. */
    withDetails?: boolean;
}

export async function getFilteredPlacesWithStats(
    actor?: ActorRef,
    neighborhood?: string[],
    minRating?: number,
    additionalInfo?: string[],
    { featureIds, sortByRating, limit, placeIds, withDetails }: FilteredPlacesOptions = {},
): Promise<{ places: PlaceWithStats[]; total: number }> {
    // Строим pipeline для агрегации
    const pipeline: mongoose.PipelineStage[] = [{ $match: VISIBLE_PLACE_MATCH }];

    if (placeIds) {
        pipeline.push({ $match: { _id: { $in: [...placeIds] } } });
    }

    // Фильтр по району (если указан) - применяем в начале
    if (neighborhood && neighborhood.length > 0) {
        pipeline.push({
            $match: {
                "properties.neighborhood": { $in: neighborhood },
            },
        });
    }
    if (additionalInfo && additionalInfo.length > 0) {
        // Каждая Amenity совпадает по любому своему написанию (OR),
        // а все выбранные Amenities должны выполняться (AND логика)
        pipeline.push({ $match: { $expr: hasAllAmenities(additionalInfo) } });
    }
    if (featureIds && featureIds.length > 0) {
        pipeline.push({ $match: { $expr: hasAllFeatures(featureIds) } });
    }

    // Получаем взаимодействия и статистику рейтингов
    pipeline.push(
        {
            $lookup: {
                from: "interactions",
                localField: "_id",
                foreignField: "placeId",
                as: "interactions",
            },
        },
        {
            $addFields: {
                favoriteCount: {
                    $size: {
                        $filter: {
                            input: "$interactions",
                            cond: { $eq: ["$$this.isFavorite", true] },
                        },
                    },
                },
                userInteractions: {
                    $filter: {
                        input: "$interactions",
                        cond: ownInteractionCond(actor),
                    },
                },
            },
        },
        ...placeStatsStages(),
        {
            $addFields: {
                // One Interaction per person and Place (unique indexes)
                ownReview: {
                    $arrayElemAt: [
                        {
                            $map: {
                                input: "$userInteractions",
                                in: {
                                    rating: "$$this.rating",
                                    characteristics: "$$this.characteristics",
                                },
                            },
                        },
                        0,
                    ],
                },
                isFavorite: {
                    $cond: {
                        if: {
                            $gt: [
                                {
                                    $size: {
                                        $filter: {
                                            input: "$userInteractions",
                                            cond: { $eq: ["$$this.isFavorite", true] },
                                        },
                                    },
                                },
                                0,
                            ],
                        },
                        then: true,
                        else: false,
                    },
                },
            },
        },
    );

    // Фильтр по минимальному рейтингу, до округления (см. placeStatsStages)
    if (minRating !== undefined && minRating !== null) {
        pipeline.push({
            $match: {
                unroundedAverageRating: { $gte: minRating },
            },
        });
    }

    // Получаем общее количество после всех фильтров
    const countPipeline = [...pipeline, { $count: "total" }];
    const countResult = await Place.aggregate(countPipeline);
    const total = countResult[0]?.total || 0;

    if (sortByRating) {
        // _id last, so the order (and the cut at `limit`) is stable
        pipeline.push({
            $sort: {
                unroundedAverageRating: -1,
                ratingCount: -1,
                "properties.name": 1,
                _id: 1,
            },
        });
    }
    if (limit !== undefined) {
        pipeline.push({ $limit: limit });
    }

    // Before the projection drops additionalInfo; no rating threshold here
    pipeline.push({
        $addFields: {
            shortlistIds: {
                $concatArrays: SHORTLISTS.map(({ id, amenities }) => ({
                    $cond: [hasAllAmenities(amenities), [id], []],
                })),
            },
        },
    });

    // Добавляем финальную проекцию
    pipeline.push({
        $project: {
            interactions: 0,
            userInteractions: 0,
            unroundedAverageRating: 0,
            ...(!withDetails && {
                "properties.additionalInfo": 0,
                "properties.openingHours": 0,
            }),
            "properties.phone": 0,
            "properties.website": 0,
        },
    });

    // Выполняем агрегацию
    const places = await Place.aggregate(pipeline);

    return { places, total };
}

