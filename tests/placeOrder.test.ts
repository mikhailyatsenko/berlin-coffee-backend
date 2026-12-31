/**
 * The Best-rated order: `places`, `filteredPlaces`, `neighborhoodShortlists`
 * and `collection` list Places in it — against a throwaway mongod.
 *
 * Run: npm test
 */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { setTestEnv, useThrowawayMongod } from "./support/mongod.js";
import { callResolver } from "./support/callResolver.js";

setTestEnv();

const { default: Place } = await import("../src/models/Place.js");
const { default: Interaction } = await import("../src/models/Interaction.js");
const { placesResolver } = await import(
  "../src/graphql/resolvers/allPlacesResolver/placesResolver.js"
);
const { filteredPlacesResolver } = await import(
  "../src/graphql/resolvers/filteredPlacesResolver/filteredPlacesResolver.js"
);
const { neighborhoodShortlistsResolver } = await import(
  "../src/graphql/resolvers/neighborhoodShortlistsResolver/neighborhoodShortlistsResolver.js"
);
const { collectionResolver } = await import(
  "../src/graphql/resolvers/collectionsResolver/collectionResolver.js"
);

useThrowawayMongod();

beforeEach(async () => {
  await Place.deleteMany({});
  await Interaction.deleteMany({});
});

/** A Place in Kreuzberg that is good for work, with one Rating per entry of `ratings`. */
async function seedPlace(name: string, ratings: number[]) {
  const place = await Place.create({
    geometry: { coordinates: [13.4163, 52.5018] },
    properties: {
      name,
      address: "Somewhere 1, Berlin",
      neighborhood: "Friedrichshain-Kreuzberg",
      additionalInfo: { Planning: [{ "Good for working on laptop": true }] },
    },
  });
  await Interaction.insertMany(
    ratings.map((rating) => ({
      placeId: place._id,
      guestId: crypto.randomUUID(),
      rating,
    })),
  );
  return place._id.toString();
}

type Listed = {
  places: {
    id: string;
    properties: {
      name: string;
      averageRating?: number | null;
      ratingCount: number;
    };
  }[];
};

const names = ({ places }: Listed) => places.map((p) => p.properties.name);

const allPlaces = () => callResolver(placesResolver, { offset: 0 });
const filtered = (minRating?: number) =>
  callResolver(filteredPlacesResolver, { minRating });
const workShortlist = async () => {
  const shortlists = await callResolver(neighborhoodShortlistsResolver, {
    neighborhood: "Friedrichshain-Kreuzberg",
  });
  return shortlists.find(({ id }) => id === "work")!;
};
const workCollection = () =>
  callResolver(collectionResolver, { ortsteil: "kreuzberg", theme: "work" });

test("the four queries put Places in one order, which two fives don't win", async () => {
  // Seeded out of order. Weighted ratings, worked out by hand:
  const twins = [
    await seedPlace("Twin", [4]), // 26.5 / 6 = 4.417
    await seedPlace("Twin", [4]), // the same, so _id decides
  ];
  await seedPlace("Bee", [4, 5]); // 31.5 / 7 = 4.5
  await seedPlace("Two fives", [5, 5]); // 32.5 / 7 = 4.643
  await seedPlace("Ant", [5, 4]); // 4.5, before Bee by name
  await seedPlace("Zed", [5, 4, 5, 4]); // 4.5, before Ant by Rating count
  await seedPlace("Five of 4.8", [5, 5, 5, 5, 4]); // 46.5 / 10 = 4.65
  await seedPlace("Five fives", [5, 5, 5, 5, 5]); // 47.5 / 10 = 4.75

  const expected = [
    "Five fives",
    "Five of 4.8",
    "Two fives",
    "Zed",
    "Ant",
    "Bee",
    "Twin",
    "Twin",
  ];
  for (const [query, list] of [
    ["places", await allPlaces()],
    ["filteredPlaces", await filtered()],
    ["filteredPlaces with minRating", await filtered(4)],
    ["collection", await workCollection()],
  ] as const) {
    assert.deepEqual(names(list), expected, query);
    assert.deepEqual(
      list.places.slice(-2).map(({ id }) => id),
      twins,
      query,
    );
  }

  const shortlist = await workShortlist();
  assert.deepEqual(names(shortlist), expected.slice(0, 5));
  assert.equal(shortlist.total, 8);
});

test("Places without Ratings come last, even after the worst rated", async () => {
  await seedPlace("Unrated B", []);
  await seedPlace("Unrated A", []);
  await seedPlace("Ones", [1, 1, 1, 1]);
  await seedPlace("Good", [5]);

  const expected = ["Good", "Ones", "Unrated A", "Unrated B"];
  assert.deepEqual(names(await allPlaces()), expected);
  assert.deepEqual(names(await filtered()), expected);
});

test("the numbers shown and the threshold of 4.0 stay with the plain Average rating", async () => {
  // Weighted ratings of 4.0 and more, all three
  await seedPlace("Threes", [3]);
  // 24 fours and a three: 3.96, shown as 4.0
  await seedPlace("Almost", [...Array(24).fill(4), 3]);
  await seedPlace("Two fives", [5, 5]);

  const shown = ({ places }: Listed) =>
    places.map(({ properties: p }) => [p.name, p.averageRating, p.ratingCount]);
  const all = [
    ["Two fives", 5, 2],
    ["Threes", 3, 1],
    ["Almost", 4, 25],
  ];
  assert.deepEqual(shown(await allPlaces()), all);
  assert.deepEqual(shown(await filtered()), all);

  for (const list of [
    await filtered(4),
    await workShortlist(),
    await workCollection(),
  ]) {
    assert.deepEqual(shown(list), [["Two fives", 5, 2]]);
    assert.equal(list.total, 1);
  }
});
