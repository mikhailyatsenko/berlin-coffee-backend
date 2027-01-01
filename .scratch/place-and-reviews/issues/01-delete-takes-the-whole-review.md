# 01: Deleting a Review takes its Characteristics too, and a Review with only Photos is still shown

**What to build:** `deleteReview` with `deleteAll` also clears the Characteristics the person marked. `placeReviews` also returns a Review that has Photos but neither a Rating nor Review text.

**Blocked by:** none

**Status:** resolved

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

- [x] `deleteAll` during the upload of the first Photo: the Review stays gone after the upload ends
- [x] After `deleteAll` the Place's `characteristicCounts` have `pressed: false` for the person and a count lower by one, for a User and for a Guest, with and without Photos
- [x] The Favorite survives `deleteAll`
- [x] `deleteRating` and `deleteReviewText` leave the Characteristics
- [x] Marking again after `deleteAll` works with one toggle
- [x] A Review with only Photos is in `placeReviews` with `isOwnReview` right; one with only Characteristics isn't
- [x] The tests of the upload lease and fence (`tests/deleteReviewLeaseRace.test.ts`) pass unchanged
- [x] Tests cover all of this

## Comments

Implemented; the tests are in `tests/deleteWholeReview.test.ts`.

- The Characteristics are unset as a whole (`$unset: characteristics`) instead of set to `false` one by one: every reader and `toggleCharacteristic` take a missing one for unmarked.
- The fence hands an upload's lease back after the deletion, and with no Photos before it the counter is 0 on both sides, so the upload would have committed. The lease therefore gets `cancelled: true` in the same update that clears the Review: the upload still holds the file name and releases it, but its Photo isn't counted. A new lease replaces the whole object. No migration: a missing field means not cancelled.
- An upload whose lease has run out no longer commits, because `deleteReview` passes by such a lease.
- If the document is gone by the time the fence is taken, the answer is `NOT_FOUND`.
- The schema doesn't describe `deleteReview`, so only the comments in the code changed.
- Left as it was before this ticket, now also reachable without Photos: if the upload ends while the fence is up, or two deletions overlap, a lease can stay without an owner. New uploads are then refused with `UPLOAD_IN_PROGRESS` until it runs out (under a minute, or up to the abandoned-upload hold after a timeout), and the first of two overlapping deletions answers with an error although the second succeeds. The Review stays gone either way.
