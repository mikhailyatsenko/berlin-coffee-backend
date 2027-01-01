# 03: "My reviews" says enough to show, edit and delete each Review

**What to build:** `userReviewActivity` returns the Review's id, its Photos and Characteristics, and the Place's address and photo.

**Blocked by:** 02

**Status:** resolved

## Why

The page "My reviews" shows a Place's name, a Rating and a text and nothing to do with them. It can't offer to delete a Review because `UserReviewActivity` has no id (`src/graphql/resolvers/userReviewActivityResolver/userReviewActivityResolver.ts` even collects it and drops it), and it can't show the Place.

## Decisions

- New fields of `UserReviewActivity`, added only: `id: ID!` (the Review's), `photoNumbers: [Int!]!`, `characteristics: [Characteristic!]!`, `placeAddress: String!`, `placeImage: String!` (the Place's `image`, empty when it has none, as in `PlaceProperties`), `placeNeighborhood: String`, `ratingCount: Int!`.
- It also lists a Review with only Photos, by the same rule as `placeReviews` after tickets 01 and 02, kept in one place in the code if that is simple.
- The order stays: the latest first. The site sorts otherwise itself.
- A Place that no longer exists is left out, as now; a closed one stays, as now.
- No ImageKit call.

## Acceptance criteria

- [x] Every new field is right for a Review with everything, one with a Rating only and one with Photos only
- [x] The id works for `deleteReview`, after which the Review is gone from the answer
- [x] The query the site sends now still works
- [x] Tests cover this

## Comments

Implemented; the tests are in `tests/userReviewActivity.test.ts`.

- The rule for which Reviews a list shows is `isListedReview` in `src/utils/listedReview.ts`, used by `placeReviews` and `userReviewActivity`. By it a Review with an empty Review text and nothing else is no longer in `userReviewActivity`.
- The resolver reads the person's Reviews first and then their Places with the stats, instead of one aggregation from the Reviews, so that the shared rule applies.
- Each Review is one entry; before, several of one person for one Place would have been merged. The unique index on User and Place allows only one.
- `averageRating` stays null for a Place without Ratings; `ratingCount` is then 0.
- The local server on port 3000 wasn't restarted, so it doesn't have the new fields until it is rebuilt.
