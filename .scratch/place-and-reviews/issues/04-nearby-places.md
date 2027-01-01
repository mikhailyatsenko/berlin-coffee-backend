# 04: Good Places near a Place, those like it first

**What to build:** a query `nearbyPlaces(placeId: ID!): [Place!]!` with up to four Places for the block at the end of a Place page.

**Blocked by:** none

**Status:** resolved

## Why

A Place page ends with four text links to Collections. Three or four cards with a distance would help more. The page opened from a search engine has no list of Places loaded, and loading all 633 for four cards would slow it down, so the server picks them.

## Decisions

- Candidates: visible Places (the same rule as the lists: closed ones are left out) other than this one, with an unrounded Average rating of at least 4.0, within 3 km in a straight line.
- First those that share at least one Shortlist theme with the Place (`src/amenities/conditions.ts`, `SHORTLIST_IDS_STAGE`), nearest first; if there are fewer than four, the nearest others fill the rest. The answer itself is in order of distance, nearest first. Equal distances: by `_id`.
- Without a theme of its own the Place simply gets the nearest ones. Fewer than four within 3 km: as many as there are, also none.
- It works for a closed Place too: its page is where another Place is needed most. An unknown id is `NOT_FOUND`, a malformed one `BAD_USER_INPUT`, as in `place`.
- The Places have the fields the lists have: `geometry`, `averageRating`, `ratingCount`, `isFavorite` of the caller, `openingHours`, `shortlistIds`, `neighborhood`, and also `favoriteCount`, `ownRating` and `ownCharacteristics` of the caller: the site keeps one record per Place, and a null here would wipe the person's Rating on other pages. `formatFilteredPlace` does that; correct the "Filled by …" descriptions in `place.graphql`. No `additionalInfo`, no ImageKit call. Reuse the code of the lists and `src/utils/placeStats.ts`; don't aggregate Ratings elsewhere.
- No distance in the answer: the site works it out from the coordinates.
- Don't use `$geoNear`, `$near` or `$nearSphere`: they need the `2dsphere` index, which is only in the schema; `autoIndex` is off in production and nobody created it there, so it would fail only there. Narrow with `$geoWithin` and `$centerSphere`, which need none, and work out the distance separately.
- No new index in the database and no stored field. It must be quick: narrow by distance before anything is aggregated. Measure with 600+ Places and write the time in Comments; aim for under 50 ms.

## Acceptance criteria

- [x] The choice, the order and the limits above, each with a test
- [x] Closed Places and the Place itself are never in the answer
- [x] `averageRating` and `shortlistIds` equal those of `places` for the same Place
- [x] It works in a database without the `2dsphere` index (a test)
- [x] `isFavorite` and `ownRating` are right for a User and a Guest
- [x] The time is written in Comments

## Comments

Implemented in `src/graphql/resolvers/nearbyPlacesResolver/`; the tests are in `tests/nearbyPlaces.test.ts`.

- Time, on a local MongoDB without the `2dsphere` index, 700 made-up Places (about 250 within 3 km of the centre), 10 Reviews and 50 Amenities each, 200 calls: median 10 ms, 95th percentile 14 ms, slowest 25 ms. In the worst case, where no Place near by reaches 4.0 and the Reviews of them all are read: median 37 ms, 95th percentile 57 ms. Not measured on production.
- The Places within 3 km are first read with their coordinates and themes only and put in order of preference; their Reviews are then read in batches of 12, 24, 48… until four good ones are found. Each batch goes through `getFilteredPlacesWithStats`, the code of `filteredPlaces`, so the numbers and fields are the same.
- The distance is the haversine one with the Earth's mean radius, 6371 km (`src/geography/distance.ts`).
- The 4.0 is `SHORTLIST_MIN_RATING`, the threshold of the Shortlists and Collections.
- The review found no wrong results. A Place stored without usable coordinates, which the model doesn't allow, would answer with an internal error; left as it is.
- The local server on port 3000 wasn't restarted, so it doesn't have the query until it is rebuilt.
