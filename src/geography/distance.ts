import type { Position } from "./ortsteile.js";

/** The Earth's mean radius. */
export const EARTH_RADIUS_KM = 6371;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** In a straight line over the ground (haversine). */
export function distanceKm([lngA, latA]: Position, [lngB, latB]: Position) {
  const a =
    Math.sin(radians(latB - latA) / 2) ** 2 +
    Math.cos(radians(latA)) *
      Math.cos(radians(latB)) *
      Math.sin(radians(lngB - lngA) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}
