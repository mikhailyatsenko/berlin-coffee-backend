import mongoose from "mongoose";
import { SHORTLIST_IDS_STAGE } from "../../../amenities/conditions.js";
import { SHORTLIST_MIN_RATING } from "../../../amenities/shortlists.js";
import { EARTH_RADIUS_KM, distanceKm } from "../../../geography/distance.js";
import type { Position } from "../../../geography/ortsteile.js";
import Place, { VISIBLE_PLACE_MATCH } from "../../../models/Place.js";
import { resolveActorRef, type ActorRef } from "../../../utils/reviewActor.js";
import { assertPlaceId } from "../../../utils/validateInput.js";
import { notFound } from "../../errors.js";
import type { QueryResolvers, ShortlistId } from "../../generated/types.js";
import {
  getFilteredPlacesWithStats,
  type PlaceWithStats,
} from "../filteredPlacesResolver/services/filteredPlacesAggregationService.js";
import { formatFilteredPlace } from "../filteredPlacesResolver/services/formatFilteredPlace.js";

const NEARBY_PLACES_LIMIT = 4;
const NEARBY_RADIUS_KM = 3;

/** Candidates whose Reviews are read first; most are good, so this is usually enough. */
const FIRST_BATCH_SIZE = 12;

/** What the choice needs to know about a Place before its Reviews are read. */
interface LocatedPlace {
  _id: mongoose.Types.ObjectId;
  coordinates: Position;
  shortlistIds: ShortlistId[];
}

export const nearbyPlacesResolver: QueryResolvers["nearbyPlaces"] = async (
  _parent,
  { placeId },
  { user, guest },
) => {
  assertPlaceId(placeId);
  const _id = new mongoose.Types.ObjectId(placeId);
  // Closed or not: its page is where another Place is needed most.
  const [origin] = await locatedPlaces({ _id });
  if (!origin) throw notFound("Place not found");

  const candidates = (
    await locatedPlaces({
      ...VISIBLE_PLACE_MATCH,
      _id: { $ne: _id },
      // Needs no index, unlike $near and $geoNear: production has no 2dsphere one.
      "geometry.coordinates": {
        $geoWithin: {
          $centerSphere: [
            origin.coordinates,
            NEARBY_RADIUS_KM / EARTH_RADIUS_KM,
          ],
        },
      },
    })
  )
    .map((place) => ({
      id: place._id,
      distance: distanceKm(origin.coordinates, place.coordinates),
      sharesTheme: place.shortlistIds.some((id) =>
        origin.shortlistIds.includes(id),
      ),
    }))
    .sort(
      (a, b) =>
        a.distance - b.distance || (a.id.toString() < b.id.toString() ? -1 : 1),
    );

  const chosen = await firstGoodPlaces(
    [
      ...candidates.filter(({ sharesTheme }) => sharesTheme),
      ...candidates.filter(({ sharesTheme }) => !sharesTheme),
    ].map(({ id }) => id),
    resolveActorRef(user, guest),
  );

  return candidates.flatMap(({ id }) => {
    const place = chosen.get(id.toString());
    return place ? [formatFilteredPlace(place)] : [];
  });
};

function locatedPlaces(match: mongoose.FilterQuery<unknown>) {
  return Place.aggregate<LocatedPlace>([
    { $match: match },
    SHORTLIST_IDS_STAGE,
    { $project: { coordinates: "$geometry.coordinates", shortlistIds: 1 } },
  ]);
}

/**
 * The first of these Places, in the order given, whose Average rating is high
 * enough. Goes through them in growing batches: the centre of Berlin has
 * hundreds within reach, and reading the Reviews of them all is slow.
 */
async function firstGoodPlaces(
  ids: mongoose.Types.ObjectId[],
  actor: ActorRef,
): Promise<Map<string, PlaceWithStats>> {
  const chosen = new Map<string, PlaceWithStats>();
  let size = FIRST_BATCH_SIZE;
  for (let start = 0; start < ids.length; start += size, size *= 2) {
    const placeIds = ids.slice(start, start + size);
    const { places } = await getFilteredPlacesWithStats(
      actor,
      undefined,
      SHORTLIST_MIN_RATING,
      undefined,
      { placeIds },
    );
    const good = new Map(places.map((place) => [place._id.toString(), place]));
    for (const id of placeIds) {
      const place = good.get(id.toString());
      if (place) chosen.set(id.toString(), place);
      if (chosen.size === NEARBY_PLACES_LIMIT) return chosen;
    }
  }
  return chosen;
}
