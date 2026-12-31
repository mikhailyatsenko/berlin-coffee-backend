# 02: Lists of Places carry opening hours and shortlistIds

**What to build:** `places`, `filteredPlaces` and `neighborhoodShortlists` fill `openingHours`; `places` also fills `shortlistIds`. The site then says "Open now" on every card, filters by it, and shows icons of Amenities on the main page.

**Blocked by:** 01 (Every list in one order)

**Status:** ready-for-agent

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

- [ ] The three queries return the hours of a Place as `place` does, and `[]` without hours
- [ ] `places` and `filteredPlaces` give one Place the same `shortlistIds`
- [ ] `additionalInfo` is still absent from lists
- [ ] The time of `places` before and after is written in Comments
- [ ] Tests cover all of this
