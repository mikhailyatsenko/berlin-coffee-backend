import { cache } from "../../../../utils/cache.js";
import { getPlaceImages } from "../../../../utils/imagekit.js";

const MINUTE = 60 * 1000;
const PHOTOS_TTL = 30 * MINUTE;
/** Nearly every Place has photos, so an empty list is more likely a slip than the truth. */
const EMPTY_TTL = 4 * MINUTE;
/** How long a Place waits after a failed lookup before ImageKit is asked again. */
const RETRY_AFTER_FAILURE = 30 * 1000;

/** Lookups under way, by Place id: simultaneous requests share one. */
const lookups = new Map<string, Promise<string[]>>();

/**
 * The file paths of a Place's photos, cached. Never throws because of ImageKit:
 * after a failed lookup it gives the last list known for the Place, or an empty
 * one, and asks again soon.
 */
export async function placeImages(placeId: string): Promise<string[]> {
  const cached = cache.get<string[]>(`images:${placeId}`);
  if (cached) return cached;

  let lookup = lookups.get(placeId);
  if (!lookup) {
    lookup = lookUp(placeId).finally(() => lookups.delete(placeId));
    lookups.set(placeId, lookup);
  }
  return lookup;
}

async function lookUp(placeId: string): Promise<string[]> {
  const key = `images:${placeId}`;
  // Starts with `key`, so that cache.invalidateImages drops both.
  const lastKnownKey = `${key}:last-known`;
  try {
    const images = await getPlaceImages(placeId);
    cache.set(key, images, images.length > 0 ? PHOTOS_TTL : EMPTY_TTL);
    cache.set(lastKnownKey, images, Infinity);
    return images;
  } catch (error) {
    console.error(`Error fetching images for place ${placeId}:`, error);
    const images = cache.get<string[]>(lastKnownKey) ?? [];
    cache.set(key, images, RETRY_AFTER_FAILURE);
    return images;
  }
}
