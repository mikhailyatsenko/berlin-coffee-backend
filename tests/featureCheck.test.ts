/**
 * What `npm run features:check` counts, against a throwaway mongod: Amenities
 * nobody has reviewed yet, how many Places each Feature has, and catalogue
 * names that are gone from the data. Printing is not tested.
 *
 * Run: npm test
 */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { setTestEnv, useThrowawayMongod } from "./support/mongod.js";

setTestEnv();

const { default: Place } = await import("../src/models/Place.js");
const { checkFeatures } = await import("../src/scripts/featureCheck.js");

useThrowawayMongod();

beforeEach(async () => {
  await Place.deleteMany({});
});

/** Adds `count` Places with this additionalInfo. */
async function addPlaces(
  count: number,
  additionalInfo: unknown,
  businessStatus = "OPERATIONAL",
) {
  // Past Mongoose: the stored shape is not enforced, and nulls do occur.
  await Place.collection.insertMany(
    Array.from({ length: count }, (_, i) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [13.4, 52.5] },
      properties: {
        name: `Place ${i}`,
        address: "Berlin",
        additionalInfo,
        businessStatus,
      },
    })),
  );
}

async function feature(id: string) {
  const { features } = await checkFeatures();
  const found = features.find((usage) => usage.feature.id === id);
  assert.ok(found, id);
  const { places, share, tooFew, tooCommon } = found;
  return { places, share, tooFew, tooCommon };
}

test("lists Amenities neither offered nor hidden, with category, most Places first", async () => {
  await addPlaces(1, { Offerings: [{ "Oat milk": true }] });
  await addPlaces(2, {
    Amenities: [{ "Phone booth": true }, { "Wi-Fi": true }],
    Payments: [{ "Credit cards": true }],
  });

  const { unreviewed } = await checkFeatures();

  assert.deepEqual(unreviewed, [
    { amenity: "Phone booth", categories: ["Amenities"], places: 2 },
    { amenity: "Oat milk", categories: ["Offerings"], places: 1 },
  ]);
});

test("counts a Place once, however often it lists an Amenity or has a Feature", async () => {
  await addPlaces(1, {
    Amenities: [{ "Phone booth": true }, { "Wi-Fi": true }],
    Other: [{ "Phone booth": true }, { "Free Wi-Fi": true }],
  });

  const { unreviewed } = await checkFeatures();

  assert.deepEqual(unreviewed, [
    { amenity: "Phone booth", categories: ["Amenities", "Other"], places: 1 },
  ]);
  assert.equal((await feature("wifi")).places, 1);
});

test("leaves out closed Places, Amenities that are false and missing data", async () => {
  const amenities = { Amenities: [{ "Phone booth": true }, { "Wi-Fi": true }] };
  await addPlaces(1, amenities, "CLOSED_TEMPORARILY");
  await addPlaces(1, amenities, "CLOSED_PERMANENTLY");
  await addPlaces(1, { Amenities: [{ "Phone booth": false }, null], Other: null });
  await addPlaces(1, null);

  const report = await checkFeatures();

  assert.equal(report.visiblePlaces, 2);
  assert.deepEqual(report.unreviewed, []);
  assert.equal((await feature("wifi")).places, 0);
  assert.ok(report.gone.includes("Wi-Fi"));
});

test("a category stored as an object instead of a list does not stop the check", async () => {
  await addPlaces(1, { Amenities: { "Wi-Fi": true } });

  assert.equal((await feature("wifi")).places, 1);
});

test("marks a Feature on fewer than 20 Places or on more than 75% of them", async () => {
  // Of 40 Places: Quiet 19, Lunch 20, Wi-Fi 30 (75%), Outdoor seating 31.
  const names = (list: string[]) => ({
    Any: list.map((name) => ({ [name]: true })),
  });
  await addPlaces(19, names(["Quiet", "Lunch", "Wi-Fi", "Outdoor seating"]));
  await addPlaces(1, names(["Lunch", "Wi-Fi", "Outdoor seating"]));
  await addPlaces(10, names(["Wi-Fi", "Outdoor seating"]));
  await addPlaces(1, names(["Outdoor seating"]));
  await addPlaces(9, {});

  assert.deepEqual(await feature("quiet"), {
    places: 19, share: 0.475, tooFew: true, tooCommon: false,
  });
  assert.deepEqual(await feature("lunch"), {
    places: 20, share: 0.5, tooFew: false, tooCommon: false,
  });
  assert.deepEqual(await feature("wifi"), {
    places: 30, share: 0.75, tooFew: false, tooCommon: false,
  });
  assert.deepEqual(await feature("outdoorSeating"), {
    places: 31, share: 0.775, tooFew: false, tooCommon: true,
  });
});

test("names the offered and hidden Amenities no visible Place has any more", async () => {
  await addPlaces(1, { Any: [{ "Wi-Fi": true }, { Coffee: true }] });

  const { gone } = await checkFeatures();

  assert.ok(gone.includes("Free Wi-Fi"), "offered");
  assert.ok(gone.includes("Takeaway"), "hidden");
  assert.ok(!gone.includes("Wi-Fi"));
  assert.ok(!gone.includes("Coffee"));
  // Offered by two Features, named once.
  assert.equal(gone.filter((name) => name === "Wheelchair-accessible toilet").length, 1);
});

test("works on an empty database", async () => {
  const { visiblePlaces, unreviewed } = await checkFeatures();

  assert.equal(visiblePlaces, 0);
  assert.deepEqual(unreviewed, []);
  assert.deepEqual(await feature("wifi"), {
    places: 0, share: 0, tooFew: true, tooCommon: false,
  });
});
