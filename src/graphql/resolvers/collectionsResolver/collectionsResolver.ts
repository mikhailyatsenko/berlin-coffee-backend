import {
  SHORTLISTS,
  SHORTLIST_MIN_RATING,
} from "../../../amenities/shortlists.js";
import { ORTSTEILE, ortsteilAt } from "../../../geography/ortsteile.js";
import { cache } from "../../../utils/cache.js";
import type {
  CollectionSummary,
  QueryResolvers,
} from "../../generated/types.js";
import { getFilteredPlacesWithStats } from "../filteredPlacesResolver/services/filteredPlacesAggregationService.js";

const CACHE_KEY = "collections:summary";
const CACHE_TTL = 5 * 60 * 1000;

export const collectionsResolver: QueryResolvers["collections"] = async () => {
  const cached = cache.get<CollectionSummary[]>(CACHE_KEY);
  if (cached) return cached;

  const summary = await countCollections();
  cache.set(CACHE_KEY, summary, CACHE_TTL);
  return summary;
};

/**
 * Reads the Places once and counts them here. No caller is passed on: the
 * result is shared by everyone, so it must hold nothing personal.
 */
async function countCollections(): Promise<CollectionSummary[]> {
  const { places } = await getFilteredPlacesWithStats(
    undefined,
    undefined,
    SHORTLIST_MIN_RATING,
  );
  const located = places.map(({ geometry, shortlistIds }) => ({
    ortsteilId: ortsteilAt(geometry.coordinates)?.id,
    shortlistIds,
  }));

  return ORTSTEILE.flatMap((ortsteil) =>
    SHORTLISTS.map(({ id: theme }) => ({
      ortsteil,
      theme,
      total: located.filter(
        ({ ortsteilId, shortlistIds }) =>
          ortsteilId === ortsteil.id && shortlistIds.includes(theme),
      ).length,
    })),
  );
}
