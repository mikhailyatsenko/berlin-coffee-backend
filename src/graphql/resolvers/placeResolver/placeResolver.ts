import { ortsteilAt } from "../../../geography/ortsteile.js";
import { businessStatusOf } from "../../../models/Place.js";
import { badInput, notFound } from "../../errors.js";
import type { Place, QueryResolvers } from "../../generated/types.js";
import { resolveActorRef } from "../../../utils/reviewActor.js";
import { getPlaceWithStatsById } from "./services/placeAggregationService.js";
import { placeImages } from "./services/placeImagesService.js";
import { featuresOf } from "../../../amenities/features.js";

export const placeResolver: QueryResolvers["place"] = async (
  _parent,
  { placeId },
  { user, guest },
): Promise<Place> => {
  // Validate placeId presence and format (Mongo ObjectId 24-hex)
  if (!placeId || typeof placeId !== "string") {
    throw badInput("Invalid placeId");
  }

  const isValidMongoObjectId = /^[a-fA-F0-9]{24}$/.test(placeId);
  if (!isValidMongoObjectId) {
    throw badInput("Invalid placeId format");
  }

  const place = await getPlaceWithStatsById(placeId, resolveActorRef(user, guest));
  if (!place) {
    throw notFound("Place not found");
  }

  return {
    id: place._id.toString(),
    type: place.type || "Feature",
    geometry: {
      type: place.geometry.type || "Point",
      coordinates: place.geometry.coordinates,
    },
    properties: {
      id: place._id.toString(),
      name: place.properties.name || "",
      description: place.properties.description || "",
      address: place.properties.address || "",
      image: place.properties.image || "",
      images: await placeImages(placeId), // array of images for individual place
      instagram: place.properties.instagram || "",
      averageRating: place.averageRating,
      ratingCount: place.ratingCount,
      characteristicCounts: place.characteristicCounts,
      features: featuresOf(place.properties.additionalInfo).map(
        ({ id, label }) => ({ id, label }),
      ),
      favoriteCount: place.favoriteCount,
      isFavorite: place.isFavorite,
      additionalInfo: place.properties.additionalInfo || {},
      googleId: place.properties.googleId || null,
      neighborhood: place.properties.neighborhood || null,
      openingHours: place.properties.openingHours || [],
      phone: place.properties.phone || null,
      website: place.properties.website || null,
      businessStatus: businessStatusOf(place.properties.businessStatus),
      ortsteil: ortsteilAt(place.geometry.coordinates),
      shortlistIds: [],
    },
  };
};
