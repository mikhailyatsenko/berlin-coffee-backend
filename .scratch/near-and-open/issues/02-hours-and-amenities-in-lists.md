# 02: Lists of Places carry opening hours and shortlistIds

**What to build:** `places`, `filteredPlaces` and `neighborhoodShortlists` fill `openingHours`; `places` also fills `shortlistIds`. The site then says "Open now" on every card, filters by it, and shows icons of Amenities on the main page.

**Blocked by:** 01 (Every list in one order)

**Status:** resolved

## Why

Lists leave hours out: they are projected away in `placeAggregationService.ts` (`places`) and in `filteredPlacesAggregationService.ts` unless `withDetails` is set, and `formatFilteredPlace.ts` doesn't return them. `placesResolver.ts` always answers `shortlistIds: []`. 631 of 633 Places have hours. Hours of all of them are 185 KB of JSON but 9 KB compressed, and the server compresses its answers.

## Decisions

- The fields exist in the schema already; only what fills them changes, so the site in production now keeps working. Descriptions ("Filled by … only") are corrected.
- `openingHours` in lists has the form `place` and `collection` give: the stored days and texts, `[]` when there are none. Nothing is parsed here: the site works out "open now" itself, for the minute it is shown, in Berlin time.
- No `openNow` argument: the answer would be out of date within minutes and there would be two readings of the same text.
- `shortlistIds` of `places` uses the very condition `filteredPlaces` uses, from one place in the code. It must not make `places` noticeably slower: it is the first request of the main page. Measure on the local database before and after with 600+ Places and write both numbers in Comments. If the aggregation is slow, compute it in plain code from `additionalInfo` with the same spellings (`amenities/synonyms.ts`), and test that both ways agree.
- `additionalInfo` still doesn't leave the server in lists.
- `favoritePlaces` doesn't change.

## Acceptance criteria

- [x] The three queries return the hours of a Place as `place` does, and `[]` without hours
- [x] `places` and `filteredPlaces` give one Place the same `shortlistIds`
- [x] `additionalInfo` is still absent from lists
- [x] The time of `places` before and after is written in Comments
- [x] Tests cover all of this

## Comments

Done in `src/amenities/conditions.ts` (the condition, moved out of `filteredPlacesAggregationService.ts` unchanged, and `SHORTLIST_IDS_STAGE`, which both queries run); tests in `tests/listDetails.test.ts`.

**Time of `places`**, median of 40 calls of the resolver, before and after measured in turns, twice:

| Request | Before | After | JSON before | JSON after |
| --- | --- | --- | --- | --- |
| `limit: 60`, the first request of the main page | 46 ms | 49 ms | 36 KB | 55 KB (3 KB gzip) |
| `offset: 60`, the other 573 | 51 ms | 73–77 ms | 341 KB | 525 KB (21 KB gzip) |
| all 633 | 51 ms | 75–83 ms | 376 KB | 580 KB (24 KB gzip) |

- **The data was synthetic.** The local backend on port 3000 wasn't answering, so this is a throwaway MongoDB with 633 made-up Places: about a quarter of the real Amenity names each, in 11 categories, hours for seven days and 2 to 11 Ratings. Not looked at on the real Places.
- **The aggregation stays.** The first request is 3 ms slower, because the stage runs after `$limit`. The second one is about 25 ms slower, nearly all of it from `shortlistIds`; hours alone cost next to nothing. Sending `additionalInfo` to Node takes about 60 ms for all 633 before anything is computed from it, so plain code would save 15 ms at most, on the second request, and would be a second copy of the condition. If the second request turns out slow in production, that is the place to look.
- `withDetails` became `withAmenities`: hours are now in every list, so Amenities are all it still controls.
- `collections`, which only counts, now reads hours too and doesn't use them; its answer is cached, so it got no option of its own.
- `place` still answers `shortlistIds: []`, as before: the ticket is about lists.
