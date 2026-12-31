# 01: Every list of Places comes in one order that few Ratings can't win

**What to build:** `places`, `filteredPlaces`, `neighborhoodShortlists` and `collection` return Places in the same order, by a weighted rating. The numbers shown stay the plain Average rating and Rating count.

**Blocked by:** none

**Status:** resolved

## Why

Of 633 Places 246 have 2 Ratings, 282 have 5, none has more than 11; 218 have an average of 5.0. `places` (`src/graphql/resolvers/allPlacesResolver/services/placeAggregationService.ts`) sorts by `unroundedAverageRating`, then `_id`, so two fives beat everything. `filteredPlaces` doesn't sort at all unless asked (`sortByRating` in `filteredPlacesAggregationService.ts`; its resolver doesn't ask), so after a Filter the list goes 4.7, 4.7, 4.7, 4.8, 4.0.

## Decisions

- Weighted rating = (sum of Ratings + 5 × 4.5) / (Rating count + 5): as if every Place also had five Ratings of 4.5, about today's mean of all Ratings. Both numbers are named constants with that explanation. They are constants, not computed from the data: the order must not depend on Filters or shift with every Rating.
- Computed next to the other stats, in `src/utils/placeStats.ts`, the only code that aggregates Ratings.
- The order: weighted rating down, Rating count down, name, `_id`. Places without Ratings come last (the formula alone would give them 4.5).
- `filteredPlaces` always sorts this way. `sortByRating` goes away if every caller now wants it.
- `minRating` and the threshold of Shortlists and Collections keep using the plain unrounded average.
- The weighted rating is not in the schema and is projected away. Shown numbers don't change.
- Descriptions in the schema and the README that say "by Average rating" are corrected. `CONTEXT.md` gets a term for the order.
- Pages of `places` (`limit`, `offset`) neither repeat nor skip a Place, as now.

## Acceptance criteria

- [x] A Place with 5 Ratings of 4.8 comes before one with 2 Ratings of 5.0; with the same average more Ratings win
- [x] The four queries put the same Places in the same order
- [x] Places without Ratings come last; paging is stable
- [x] `averageRating`, `ratingCount`, `minRating`, `shortlistIds` and the `total` of each Shortlist are unchanged. Which five Places a Shortlist shows may change: they are the first five in the new order
- [x] Tests cover all of this

## Comments

Done in `src/utils/placeStats.ts` (`weightedRating`, `BEST_RATED_FIRST`); tests in `tests/placeOrder.test.ts`.

- **"With the same average more Ratings win" holds from an average of 4.5 up only.** Below it the formula in Decisions does the opposite, since it pulls few Ratings up towards 4.5: one Rating of 4 weighs 4.42, ten weigh 4.17. So 4, 4, 5, 4 (4.25) now comes after a single 4. The formula was followed as decided. If this looks wrong on the site, a lower assumed Rating (`ASSUMED_RATING`) moves the point where it turns.
- `sortByRating` is gone. `collections`, which only counts, now sorts too; its answer is cached and the cost is small, so it got no option of its own.
- The README says nothing about the order, so nothing was corrected there.
- `CONTEXT.md` got two terms, Weighted rating and Best-rated order. The frontend's `CONTEXT.md` doesn't have them yet.
- `favoritePlaces` keeps having no order: it isn't among the four queries.
- Two older tests held the previous order; their expected order was worked out anew by hand.
- Checked by tests on a throwaway MongoDB only: the local backend on port 3000 wasn't answering during this work, so the order wasn't looked at on the real Places.
