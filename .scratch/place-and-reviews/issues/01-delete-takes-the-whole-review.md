# 01: Deleting a Review takes its Characteristics too, and a Review with only Photos is still shown

**What to build:** `deleteReview` with `deleteAll` also clears the Characteristics the person marked. `placeReviews` also returns a Review that has Photos but neither a Rating nor Review text.

**Blocked by:** none

**Status:** ready-for-agent

## Why

- `CONTEXT.md`: Characteristics are part of a Review. `src/graphql/resolvers/deleteReviewResolver/deleteReviewResolver.ts` unsets `reviewText` and `rating` and clears the Photos, but never touches `characteristics`. After a person deleted their Review, "Delicious filter coffee" stayed marked on the Place page for good.
- The site is about to offer "remove" next to a person's Rating (`deleteRating`). Someone who rated and added Photos without text would then lose sight of their Photos: `placeReviewsResolver.ts` keeps only Interactions with `reviewText || rating`.

## Decisions

- `deleteAll` clears all eight Characteristics, in the same atomic update as the other fields, in both branches (with and without Photos). `isFavorite` is not part of a Review and stays.
- A first Photo that is still uploading must not bring the deleted Review back: today the deletion passes by the fence when `reviewImages` is 0, the upload then counts 1, and by the rule below the Review would be shown again. So when the Review has a live `photoUploadLease`, `deleteAll` and `deleteReviewText` go through the fence even without Photos. Decide and write atomically, so that a lease taken in between isn't missed. Without a lease and without Photos neither ImageKit nor the lease is touched, as now.
- `deleteReviewText` and `deleteRating` leave Characteristics as they are: they remove one part.
- A Characteristic can be marked again afterwards with one `toggleCharacteristic`, and the counts of the Place are right at once.
- `placeReviews` returns an Interaction with a Rating, Review text or at least one Photo. One with only Characteristics or only a Favorite is still left out.
- Average rating and Rating count don't change by this: they count Ratings.
- The arguments and the result of `deleteReview` stay as they are. Correct its comment and, if something in the schema describes it, the description.
- No migration and no script: only what people do from now on changes.

## Acceptance criteria

- [ ] `deleteAll` during the upload of the first Photo: the Review stays gone after the upload ends
- [ ] After `deleteAll` the Place's `characteristicCounts` have `pressed: false` for the person and a count lower by one, for a User and for a Guest, with and without Photos
- [ ] The Favorite survives `deleteAll`
- [ ] `deleteRating` and `deleteReviewText` leave the Characteristics
- [ ] Marking again after `deleteAll` works with one toggle
- [ ] A Review with only Photos is in `placeReviews` with `isOwnReview` right; one with only Characteristics isn't
- [ ] The tests of the upload lease and fence (`tests/deleteReviewLeaseRace.test.ts`) pass unchanged
- [ ] Tests cover all of this

## Comments
