import { cache } from "../../../../utils/cache.js";
import { getPlaceImages } from "../../../../utils/imagekit.js";

const MINUTE = 60 * 1000;
const PHOTOS_TTL = 30 * MINUTE;
/** Nearly every Place has photos, so an empty list is more likely a slip than the truth. */
const EMPTY_TTL = 4 * MINUTE;
/** How long a Place waits after a failed lookup before ImageKit is asked again. */
const FAILURE_TTL = MINUTE / 2;

const imagesKey = (placeId: string) => `images:${placeId}`;
/** Starts with imagesKey, so that cache.invalidateImages drops both. */
const lastKnownKey = (placeId: string) => `${imagesKey(placeId)}:last-known`;

/** Lookups under way, by Place id: simultaneous requests share one. */
const lookups = new Map<string, Promise<string[]>>();

/**
 * The file paths of a Place's photos, cached. Never throws because of ImageKit:
 * after a failed lookup it gives the last photos known for the Place, or an
 * empty list, and asks again soon.
 */
export async function placeImages(placeId: string): Promise<string[]> {
  const cached = cache.get<string[]>(imagesKey(placeId));
  if (cached) return cached;

  let lookup = lookups.get(placeId);
  if (!lookup) {
    lookup = refreshImages(placeId).finally(() => lookups.delete(placeId));
    lookups.set(placeId, lookup);
  }
  return lookup;
}

/** Asks ImageKit and caches what `place` should answer until the next lookup. */
async function refreshImages(placeId: string): Promise<string[]> {
  try {
    const images = await getPlaceImages(placeId);
    if (images.length === 0) {
      // Not remembered as the last known list: it may be a slip.
      cache.set(imagesKey(placeId), images, EMPTY_TTL);
    } else {
      cache.set(imagesKey(placeId), images, PHOTOS_TTL);
      cache.set(lastKnownKey(placeId), images, Infinity);
    }
    return images;
  } catch (error) {
    console.error("Error fetching images for place:", error);
    const images = cache.get<string[]>(lastKnownKey(placeId)) ?? [];
    cache.set(imagesKey(placeId), images, FAILURE_TTL);
    return images;
  }
}
