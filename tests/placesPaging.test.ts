/**
 * The site loads `places` in two parts: the first 60, then the rest. Together
 * they have to hold every Place once — against a throwaway mongod.
 *
 * Run: npm test
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { setTestEnv, useThrowawayMongod } from "./support/mongod.js";
import { callResolver } from "./support/callResolver.js";

setTestEnv();

const { default: Place } = await import("../src/models/Place.js");
const { default: Interaction } = await import("../src/models/Interaction.js");
const { placesResolver } = await import(
  "../src/graphql/resolvers/allPlacesResolver/placesResolver.js"
);

useThrowawayMongod();

test("two parts of the list hold every Place once when ratings tie", async () => {
  const created = await Place.create(
    Array.from({ length: 300 }, (_, i) => ({
      geometry: { coordinates: [13.4, 52.5] },
      // Few names, so that the cut also falls among namesakes
      properties: { name: `Place ${i % 3}`, address: "Somewhere 1, Berlin" },
    })),
  );
  // 75 Places share the top rating, so the cut at 60 falls among equals
  await Interaction.create(
    created.map(({ _id }, i) => ({
      placeId: _id,
      guestId: crypto.randomUUID(),
      rating: 1 + ((i * 7) % 4),
    })),
  );

  const first = await callResolver(placesResolver, { limit: 60, offset: 0 });
  const rest = await callResolver(placesResolver, { offset: 60 });

  const ids = [...first.places, ...rest.places].map((p) => String(p.id));
  assert.deepEqual(ids.sort(), created.map((p) => String(p._id)).sort());
});
