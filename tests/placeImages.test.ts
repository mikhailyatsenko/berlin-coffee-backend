/**
 * The photo list of `place` when ImageKit fails, lists nothing or is slow.
 * Queries run through a real ApolloServer against a throwaway mongod; ImageKit
 * is a fake listFiles, and the clock is moved forward instead of waiting.
 *
 * Run: npm test
 */
import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { ApolloServer } from "@apollo/server";
import type { Context } from "../src/graphql/context.js";
import { setTestEnv, useThrowawayMongod } from "./support/mongod.js";

setTestEnv();

const { default: ImageKit } = await import("imagekit");
const { default: Place } = await import("../src/models/Place.js");
const { typeDefs, resolvers } = await import("../src/graphql/index.js");
const { formatError } = await import("../src/graphql/formatError.js");

useThrowawayMongod();

const server = new ApolloServer({ typeDefs, resolvers, formatError });

const SECOND = 1000;
const MINUTE = 60 * SECOND;

// --- fakes -----------------------------------------------------------------

let clockOffset = 0;
const realNow = Date.now.bind(Date);
mock.method(Date, "now", () => realNow() + clockOffset);
const pass = (ms: number) => {
  clockOffset += ms;
};

const logged = mock.method(console, "error", () => {});

/** What ImageKit answers now, and how many times it was asked. */
let answer: (path: string) => Promise<unknown[]>;
let asked = 0;

(
  ImageKit.prototype as unknown as {
    listFiles: (o: { path: string }) => Promise<unknown[]>;
  }
).listFiles = ({ path }) => {
  asked++;
  return answer(path);
};

const hasPhotos =
  (...names: string[]) =>
  async (path: string) => [
    { type: "folder", name: "old" },
    ...names.map((name) => ({ type: "file", filePath: `/${path}/${name}` })),
  ];
const isEmpty = async () => [];
/** The SDK rejects with the response body, not an Error, and hides the status. */
const refusal = Object.defineProperty(
  { message: "Rate limit exceeded" },
  "$ResponseMetadata",
  { value: { statusCode: 429 }, enumerable: false },
);
const fails = () => Promise.reject(refusal);

beforeEach(() => {
  asked = 0;
  logged.mock.resetCalls();
});

// --- helpers ---------------------------------------------------------------

async function seedPlace() {
  const { insertedId } = await Place.collection.insertOne({
    type: "Feature",
    geometry: { type: "Point", coordinates: [13.4, 52.5] },
    properties: { name: "Cafe", address: "Somewhere 1, Berlin" },
  });
  return insertedId.toString();
}

/** The Place's photos as `place` returns them, by file name. */
async function photosOf(placeId: string): Promise<string[]> {
  const response = await server.executeOperation(
    {
      query: `query ($placeId: ID!) {
        place(placeId: $placeId) { properties { name images } }
      }`,
      variables: { placeId },
    },
    // An anonymous caller: the query doesn't read `res`.
    { contextValue: {} as Context },
  );
  assert.equal(response.body.kind, "single");
  const { data, errors } = JSON.parse(
    JSON.stringify(response.body.singleResult),
  );
  assert.equal(errors, undefined);
  assert.equal(data.place.properties.name, "Cafe");
  const folder = `/places-main-img/${placeId}/`;
  return data.place.properties.images.map((path: string) => {
    assert.ok(path.startsWith(folder), path);
    return path.slice(folder.length);
  });
}

// --- tests -----------------------------------------------------------------

test("a failed lookup with nothing known gives no photos, and is asked again within a minute", async () => {
  const placeId = await seedPlace();
  answer = fails;
  assert.deepEqual(await photosOf(placeId), []);

  answer = hasPhotos("main.jpg", "2.jpg");
  pass(MINUTE);
  assert.deepEqual(await photosOf(placeId), ["main.jpg", "2.jpg"]);
});

test("during an outage ImageKit isn't asked on every visit, and the failure is logged with its cause", async () => {
  const placeId = await seedPlace();
  answer = fails;
  await photosOf(placeId);
  pass(10 * SECOND);
  await photosOf(placeId);
  assert.equal(asked, 1);

  assert.equal(logged.mock.callCount(), 1);
  const error: Error = logged.mock.calls[0].arguments[1];
  assert.match(error.message, new RegExp(`${placeId}.*429`));
  assert.equal(error.cause, refusal);
});

test("a failed lookup gives the last known photos, however long ImageKit fails", async () => {
  const placeId = await seedPlace();
  answer = hasPhotos("main.jpg");
  await photosOf(placeId);

  answer = fails;
  for (const wait of [31 * MINUTE, MINUTE, 120 * MINUTE]) {
    pass(wait);
    assert.deepEqual(await photosOf(placeId), ["main.jpg"]);
  }
  assert.equal(asked, 4);

  answer = hasPhotos("main.jpg", "2.jpg");
  pass(MINUTE);
  assert.deepEqual(await photosOf(placeId), ["main.jpg", "2.jpg"]);
});

test("an empty list in between doesn't make a failed lookup forget the photos", async () => {
  const placeId = await seedPlace();
  answer = hasPhotos("main.jpg");
  await photosOf(placeId);
  answer = isEmpty;
  pass(31 * MINUTE);
  assert.deepEqual(await photosOf(placeId), []);
  answer = fails;
  pass(5 * MINUTE);
  assert.deepEqual(await photosOf(placeId), ["main.jpg"]);
});

test("a list with photos is kept for 30 minutes", async () => {
  const placeId = await seedPlace();
  answer = hasPhotos("main.jpg");
  await photosOf(placeId);

  answer = hasPhotos("main.jpg", "2.jpg");
  pass(29 * MINUTE);
  assert.deepEqual(await photosOf(placeId), ["main.jpg"]);
  assert.equal(asked, 1);
  pass(2 * MINUTE);
  assert.deepEqual(await photosOf(placeId), ["main.jpg", "2.jpg"]);
});

test("an empty list is kept briefly, 5 minutes at most", async () => {
  const placeId = await seedPlace();
  answer = isEmpty;
  assert.deepEqual(await photosOf(placeId), []);

  answer = hasPhotos("main.jpg");
  pass(2 * MINUTE);
  assert.deepEqual(await photosOf(placeId), []);
  assert.equal(asked, 1);
  pass(3 * MINUTE);
  assert.deepEqual(await photosOf(placeId), ["main.jpg"]);
  assert.equal(logged.mock.callCount(), 0);
});

test("simultaneous requests for one Place share one lookup", async () => {
  const [placeId, otherId] = [await seedPlace(), await seedPlace()];
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  answer = async (path) => {
    await held;
    return hasPhotos("main.jpg")(path);
  };
  const requests = [placeId, placeId, placeId, otherId].map(photosOf);
  // Long enough for every request to get to its lookup.
  await new Promise((resolve) => setTimeout(resolve, 300));
  release();
  for (const photos of await Promise.all(requests)) {
    assert.deepEqual(photos, ["main.jpg"]);
  }
  assert.equal(asked, 2);
});

test("a lookup ImageKit never answers is given up on, and the next one can succeed", async (t) => {
  const placeId = await seedPlace();
  answer = () => new Promise(() => {});
  // Fire the lookup's own timeout at once; leave every other timer alone.
  const realSetTimeout = globalThis.setTimeout;
  const timers = t.mock.method(globalThis, "setTimeout", ((
    callback: () => void,
    ms?: number,
    ...args: []
  ) =>
    realSetTimeout(
      callback,
      ms === 10 * SECOND && asked > 0 ? 0 : ms,
      ...args,
    )) as typeof setTimeout);
  assert.deepEqual(await photosOf(placeId), []);
  timers.mock.restore();

  answer = hasPhotos("main.jpg");
  pass(MINUTE);
  assert.deepEqual(await photosOf(placeId), ["main.jpg"]);
});
