import { featuresOf } from "../../../amenities/features.js";
import {
  SHORTLISTS,
  SHORTLIST_MIN_RATING,
} from "../../../amenities/shortlists.js";
import {
  ORTSTEILE,
  ortsteilAt,
  type OrtsteilId,
} from "../../../geography/ortsteile.js";
import Place, { VISIBLE_PLACE_MATCH } from "../../../models/Place.js";
import { resolveActorRef } from "../../../utils/reviewActor.js";
import { badInput } from "../../errors.js";
import type { QueryResolvers } from "../../generated/types.js";
import { getFilteredPlacesWithStats } from "../filteredPlacesResolver/services/filteredPlacesAggregationService.js";
import { formatFilteredPlace } from "../filteredPlacesResolver/services/formatFilteredPlace.js";

export const collectionResolver: QueryResolvers["collection"] = async (
  _parent,
  args,
  { user, guest },
) => {
  const ortsteil = ORTSTEILE.find(({ id }) => id === args.ortsteil);
  if (!ortsteil) throw badInput("Unknown Ortsteil");
  const theme = SHORTLISTS.find(({ id }) => id === args.theme);
  if (!theme) throw badInput("Unknown theme");

  // The theme's Amenities, as in the Shortlists and in shortlistIds, which the
  // summary counts: all three run the same condition.
  const { places, total } = await getFilteredPlacesWithStats(
    resolveActorRef(user, guest),
    undefined,
    SHORTLIST_MIN_RATING,
    [...theme.amenities],
    {
      placeIds: await placeIdsIn(ortsteil.id),
      sortByRating: true,
      withDetails: true,
    },
  );

  return {
    places: places.map((place) => {
      const formatted = formatFilteredPlace(place);
      return {
        ...formatted,
        properties: {
          ...formatted.properties,
          openingHours: place.properties.openingHours ?? [],
          features: featuresOf(place.properties.additionalInfo).map(
            ({ id, label }) => ({ id, label }),
          ),
        },
      };
    }),
    total,
  };
};

/**
 * The Places standing in the Ortsteil. Asked by coordinates and before the
 * list itself, so that Reviews are read for these Places only.
 */
async function placeIdsIn(ortsteilId: OrtsteilId) {
  const places = await Place.find(VISIBLE_PLACE_MATCH, {
    "geometry.coordinates": 1,
  }).lean();
  return places
    .filter(
      ({ geometry }) => ortsteilAt(geometry.coordinates)?.id === ortsteilId,
    )
    .map(({ _id }) => _id);
}
