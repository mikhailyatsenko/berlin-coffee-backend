/**
 * The Ortsteil a Place stands in, worked out from its coordinates. Queries run
 * through a real ApolloServer against a throwaway mongod; areas with holes or
 * several parts, which none of the seven has today, and shared borders are also
 * tested on the module.
 *
 * Which Ortsteil each point is in was read from the official map, the source
 * named in src/geography/ortsteilBoundaries.ts.
 *
 * Run: npm test
 */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { ApolloServer } from "@apollo/server";
import type { Position } from "../src/geography/ortsteile.js";
import type { Context } from "../src/graphql/context.js";
import { setTestEnv, useThrowawayMongod } from "./support/mongod.js";

setTestEnv();

const { default: Place } = await import("../src/models/Place.js");
const { typeDefs, resolvers } = await import("../src/graphql/index.js");
const { formatError } = await import("../src/graphql/formatError.js");
const { cache } = await import("../src/utils/cache.js");
const { isInsideArea } = await import("../src/geography/ortsteile.js");
const { ORTSTEIL_BOUNDARIES } = await import(
  "../src/geography/ortsteilBoundaries.js"
);

useThrowawayMongod();

const server = new ApolloServer({ typeDefs, resolvers, formatError });

beforeEach(async () => {
  await Place.deleteMany({});
});

async function run(query: string, variables: Record<string, unknown> = {}) {
  const response = await server.executeOperation(
    { query, variables },
    // An anonymous caller: none of these queries reads `res`.
    { contextValue: {} as Context },
  );
  assert.equal(response.body.kind, "single");
  // graphql-js builds results on null prototypes; compare them as the client would.
  const { data, errors } = JSON.parse(
    JSON.stringify(response.body.singleResult),
  );
  assert.equal(errors, undefined);
  return data;
}

async function seedPlace(coordinates: Position) {
  const { insertedId } = await Place.collection.insertOne({
    type: "Feature",
    geometry: { type: "Point", coordinates },
    properties: { name: "Cafe", address: "Somewhere 1, Berlin" },
  });
  const placeId = insertedId.toString();
  // Keep `place` off ImageKit: its image list comes from the cache.
  cache.set(`images:${placeId}`, [], 60_000);
  return placeId;
}

async function ortsteilOf(coordinates: Position) {
  const data = await run(
    `query ($placeId: ID!) {
      place(placeId: $placeId) {
        properties { ortsteil { id name neighborhood } }
      }
    }`,
    { placeId: await seedPlace(coordinates) },
  );
  return data.place.properties.ortsteil;
}

const wellInside: [string, Position, object][] = [
  [
    "Alexanderplatz",
    [13.4132, 52.5219],
    { id: "mitte", name: "Mitte", neighborhood: "Mitte" },
  ],
  [
    "Schloss Charlottenburg",
    [13.2957, 52.5209],
    {
      id: "charlottenburg",
      name: "Charlottenburg",
      neighborhood: "Charlottenburg-Wilmersdorf",
    },
  ],
  [
    "Kollwitzplatz",
    [13.4175, 52.5362],
    {
      id: "prenzlauer-berg",
      name: "Prenzlauer Berg",
      neighborhood: "Pankow",
    },
  ],
  [
    "Oranienplatz",
    [13.4163, 52.5018],
    {
      id: "kreuzberg",
      name: "Kreuzberg",
      neighborhood: "Friedrichshain-Kreuzberg",
    },
  ],
  [
    "Boxhagener Platz",
    [13.4595, 52.511],
    {
      id: "friedrichshain",
      name: "Friedrichshain",
      neighborhood: "Friedrichshain-Kreuzberg",
    },
  ],
  [
    "Rathaus Neukölln",
    [13.435, 52.4813],
    { id: "neukoelln", name: "Neukölln", neighborhood: "Neukölln" },
  ],
  [
    "Rathaus Schöneberg",
    [13.3441, 52.485],
    {
      id: "schoeneberg",
      name: "Schöneberg",
      neighborhood: "Tempelhof-Schöneberg",
    },
  ],
];

for (const [where, point, ortsteil] of wellInside) {
  test(`${where} is in its Ortsteil, with id, name and Neighborhood`, async () => {
    assert.deepEqual(await ortsteilOf(point), ortsteil);
  });
}

for (const [where, point] of [
  [
    "Leopoldplatz, in the Neighborhood of Mitte but in Wedding",
    [13.3592, 52.5466],
  ],
  ["Potsdam, outside Berlin", [13.0586, 52.4009]],
] as [string, Position][]) {
  test(`${where}: no Ortsteil`, async () => {
    assert.equal(await ortsteilOf(point), null);
  });
}

// Pairs of points about 2 m to either side of one stretch of boundary.
for (const [oneSide, onePoint, otherSide, otherPoint] of [
  ["kreuzberg", [13.426979, 52.494013], "neukoelln", [13.426952, 52.493981]],
  [
    "kreuzberg",
    [13.442032, 52.502617],
    "friedrichshain",
    [13.442069, 52.502645],
  ],
  ["mitte", [13.40561, 52.538138], "prenzlauer-berg", [13.405666, 52.538149]],
  [
    "charlottenburg",
    [13.338228, 52.501944],
    "schoeneberg",
    [13.338278, 52.501924],
  ],
  // Wedding and Weißensee are outside the seven.
  ["mitte", [13.370238, 52.536731], null, [13.370202, 52.536759]],
  ["prenzlauer-berg", [13.452222, 52.545095], null, [13.452254, 52.545125]],
] as [string, Position, string | null, Position][]) {
  test(`just inside ${oneSide} and just outside, in ${otherSide ?? "none of the seven"}`, async () => {
    assert.equal((await ortsteilOf(onePoint)).id, oneSide);
    assert.equal((await ortsteilOf(otherPoint))?.id ?? null, otherSide);
  });
}

// The ends of the stretches above, as published for both neighbours.
for (const [point, neighbours] of [
  [
    [13.42575354, 52.49439109],
    ["kreuzberg", "neukoelln"],
  ],
  [
    [13.42817732, 52.49360275],
    ["kreuzberg", "neukoelln"],
  ],
  [
    [13.44255187, 52.50239],
    ["kreuzberg", "friedrichshain"],
  ],
  [
    [13.40581403, 52.53778436],
    ["mitte", "prenzlauer-berg"],
  ],
  [
    [13.33791235, 52.50161866],
    ["charlottenburg", "schoeneberg"],
  ],
] as [Position, string[]][]) {
  test(`${point}, shared by ${neighbours.join(" and ")}, is in exactly one of the seven`, async () => {
    const holders = Object.entries(ORTSTEIL_BOUNDARIES)
      .filter(([, area]) => isInsideArea(area, point))
      .map(([id]) => id);
    assert.equal(holders.length, 1, `in ${holders}`);
    assert.ok(neighbours.includes(holders[0]), `in ${holders}`);
    assert.equal((await ortsteilOf(point)).id, holders[0]);
  });
}

test("lists leave the Ortsteil null", async () => {
  await seedPlace([13.4163, 52.5018]);
  const data = await run(`{
    places { places { properties { ortsteil { id } } } }
    filteredPlaces { places { properties { ortsteil { id } } } }
  }`);
  const list = { places: [{ properties: { ortsteil: null } }] };
  assert.deepEqual(data, { places: list, filteredPlaces: list });
});

const square = (from: number, to: number): Position[] => [
  [from, from],
  [to, from],
  [to, to],
  [from, to],
  [from, from],
];

test("an area with a hole and a second part", () => {
  const area = [[square(0, 10), square(4, 6)], [square(20, 30)]];
  assert.equal(isInsideArea(area, [2, 2]), true);
  assert.equal(isInsideArea(area, [5, 5]), false, "in the hole");
  assert.equal(isInsideArea(area, [25, 25]), true, "in the second part");
  assert.equal(isInsideArea(area, [15, 15]), false, "between the parts");
});

test("every point of a shared border is on one side only, whichever way each area runs", () => {
  const left: Position[] = [
    [0, 0],
    [1, 0],
    [2.7, 3.1],
    [1, 7],
    [0, 7],
    [0, 0],
  ];
  const right: Position[] = [
    [1, 0],
    [9, 0],
    [9, 7],
    [1, 7],
    [2.7, 3.1],
    [1, 0],
  ];
  for (let step = 0; step < 100; step++) {
    const t = step / 100;
    const point: Position = [1 + 1.7 * t, 3.1 * t];
    for (const other of [right, [...right].reverse()]) {
      assert.notEqual(
        isInsideArea([[left]], point),
        isInsideArea([[other]], point),
        `at ${point}`,
      );
    }
  }
});
