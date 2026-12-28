/**
 * Which of the seven Ortsteile a point is in (CONTEXT.md: Ortsteil), worked out
 * from the official boundaries. Nothing is stored, so a new or moved Place is
 * right by itself.
 */
import type { BERLIN_NEIGHBORHOODS } from "../utils/berlinGeography.js";
import { ORTSTEIL_BOUNDARIES } from "./ortsteilBoundaries.js";

export type Position = [longitude: number, latitude: number];
/** GeoJSON MultiPolygon coordinates: parts, each an outer ring and its holes. */
export type MultiPolygon = Position[][][];

type Neighborhood = (typeof BERLIN_NEIGHBORHOODS)[number];

/** The id is also the slug in the client's addresses. */
export const ORTSTEILE = [
  { id: "mitte", name: "Mitte", neighborhood: "Mitte" },
  {
    id: "charlottenburg",
    name: "Charlottenburg",
    neighborhood: "Charlottenburg-Wilmersdorf",
  },
  { id: "prenzlauer-berg", name: "Prenzlauer Berg", neighborhood: "Pankow" },
  {
    id: "kreuzberg",
    name: "Kreuzberg",
    neighborhood: "Friedrichshain-Kreuzberg",
  },
  {
    id: "friedrichshain",
    name: "Friedrichshain",
    neighborhood: "Friedrichshain-Kreuzberg",
  },
  { id: "neukoelln", name: "Neukölln", neighborhood: "Neukölln" },
  {
    id: "schoeneberg",
    name: "Schöneberg",
    neighborhood: "Tempelhof-Schöneberg",
  },
] as const satisfies readonly {
  id: string;
  name: string;
  neighborhood: Neighborhood;
}[];

export type Ortsteil = (typeof ORTSTEILE)[number];
export type OrtsteilId = Ortsteil["id"];

/** The Ortsteil the point is in, null outside the seven. */
export function ortsteilAt(point: Position): Ortsteil | null {
  return (
    ORTSTEILE.find(({ id }) => isInsideArea(ORTSTEIL_BOUNDARIES[id], point)) ??
    null
  );
}

/**
 * Even-odd rule: a point is inside when a ray going east from it crosses the
 * rings an odd number of times. Counting all rings together takes care of
 * holes and of several parts.
 *
 * Areas that share a border never both hold a point on it: both get the same
 * answer from the same edge, see `crosses`. One of them does hold it, except at
 * a corner where a third area meets them, which may be the one that does.
 */
export function isInsideArea(area: MultiPolygon, point: Position): boolean {
  let inside = false;
  for (const ring of area.flat()) {
    for (let i = 1; i < ring.length; i++) {
      if (crosses(ring[i - 1], ring[i], point)) inside = !inside;
    }
  }
  return inside;
}

/** Whether a ray going east from the point crosses the edge. */
function crosses(a: Position, b: Position, [lng, lat]: Position): boolean {
  // Neighbours run along a shared edge in opposite directions. Always taking it
  // from south to north keeps rounding from giving them different answers.
  const [[southLng, southLat], [northLng, northLat]] =
    a[1] < b[1] ? [a, b] : [b, a];
  // The northern end belongs to the next edge, so a corner isn't counted twice.
  if (lat < southLat || lat >= northLat) return false;
  const edgeLng =
    southLng +
    ((lat - southLat) / (northLat - southLat)) * (northLng - southLng);
  return lng < edgeLng;
}
