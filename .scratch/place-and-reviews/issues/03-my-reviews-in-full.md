# 03: "My reviews" says enough to show, edit and delete each Review

**What to build:** `userReviewActivity` returns the Review's id, its Photos and Characteristics, and the Place's address and photo.

**Blocked by:** 02

**Status:** ready-for-agent

## Why

The page "My reviews" shows a Place's name, a Rating and a text and nothing to do with them. It can't offer to delete a Review because `UserReviewActivity` has no id (`src/graphql/resolvers/userReviewActivityResolver/userReviewActivityResolver.ts` even collects it and drops it), and it can't show the Place.

## Decisions

- New fields of `UserReviewActivity`, added only: `id: ID!` (the Review's), `photoNumbers: [Int!]!`, `characteristics: [Characteristic!]!`, `placeAddress: String!`, `placeImage: String!` (the Place's `image`, empty when it has none, as in `PlaceProperties`), `placeNeighborhood: String`, `ratingCount: Int!`.
- It also lists a Review with only Photos, by the same rule as `placeReviews` after tickets 01 and 02, kept in one place in the code if that is simple.
- The order stays: the latest first. The site sorts otherwise itself.
- A Place that no longer exists is left out, as now; a closed one stays, as now.
- No ImageKit call.

## Acceptance criteria

- [ ] Every new field is right for a Review with everything, one with a Rating only and one with Photos only
- [ ] The id works for `deleteReview`, after which the Review is gone from the answer
- [ ] The query the site sends now still works
- [ ] Tests cover this

## Comments
