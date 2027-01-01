# 02: A person can remove one Photo of their Review

**What to build:** a mutation that removes a single Photo of the caller's own Review, and a field that says which Photos a Review has.

**Blocked by:** 01

**Status:** ready-for-agent

## Why

A Review's Photos are a count, `reviewImages` on `Interaction`; the site renders `image_1.jpg .. image_<N>.jpg` in `reviewPhotoFolder(placeId, reviewId)`. So one Photo can't be removed, only all of them. Renaming the files after it is no way out: the address of `image_2.jpg` would suddenly mean another picture, and the CDN and browsers keep the old one. Replacing the count by a list of records (`.scratch/review-photos-as-list/issues/01-photo-list-instead-of-count.md`) needs a migration of production and is not this ticket.

## Decisions

- `Interaction` gets an optional list of the numbers of removed Photos, e.g. `removedPhotoNumbers: number[]`. Missing means none, so no migration is needed. The stored `reviewImages` keeps its meaning for storage: the number of the last file stored. A number is not used again while the Review keeps its Photos.
- New field `Review.photoNumbers: [Int!]!`: the numbers of the Photos that are there, ascending. The site builds the addresses from it.
- `Review.reviewImages` in the API stays for the site now in production: the highest number that is there, 0 when there are none. Say in its description that `photoNumbers` is the one to use.
- New mutation `deleteReviewPhoto(reviewId: ID!, photoNumber: Int!)`, returning the Review's id and its `photoNumbers` afterwards. The actor comes from `resolveReviewActor(user, guest, {})` like in `deleteReview`; someone else's Review reads as a missing one.
- Order: the file first (`deleteImageKitFile`, for which an absent file counts as deleted), then the number in the list, as `deletePlaceSuggestionPhoto` does. A failed ImageKit call throws and changes nothing; asking again finishes the job. A number already removed succeeds without calling ImageKit. A number that never existed is `BAD_USER_INPUT`.
- The removal takes the same `photoUploadLease` as an upload, atomically and with its own token; held by someone else, it is refused with `UPLOAD_IN_PROGRESS`. The number is written only while that token is in place, and only its own lease is released, also after a failure. Otherwise a `deleteReview` and a new `image_1.jpg` between the file's deletion and the write would mark the new Photo as removed.
- The cap of 10 (`MAX_IMAGES_PER_REVIEW`) counts the Photos that are there, so a removed one frees its slot. The next upload takes the number after the last stored file, so it can be above 10. `uploadReviewImage` still returns `reviewImages`; add `photoNumbers` to its answer.
- `deleteReview` resets the count to 0 as now (the lease tests rely on it) and clears the list in the same update.
- Everything else that reads `reviewImages` must agree: `placeReviews` (ticket 01's "at least one Photo" means one that is there), and `src/scripts/reviewPhotoCounts.ts`, where a removed number is no gap. Search for every reader.
- The photo folder's listing isn't asked for to answer `placeReviews`.

## Acceptance criteria

- [ ] `deleteReview` and a new upload in the middle of a removal: the new Photo isn't marked as removed
- [ ] Removing Photo 2 of 3 deletes `image_2.jpg` only; `photoNumbers` is `[1, 3]`, and the next upload is stored as `image_4.jpg`
- [ ] 10 Photos, one removed: one more upload is accepted, a second one is refused with `IMAGE_LIMIT_REACHED`
- [ ] A User and a Guest can remove their own; someone else's Review is `NOT_FOUND`; without an identity it is `UNAUTHENTICATED`
- [ ] A failed ImageKit call leaves the Photo; a repeated removal succeeds
- [ ] During an upload: `UPLOAD_IN_PROGRESS`
- [ ] After all Photos were removed one by one, a Review without Rating and text is no longer in `placeReviews`
- [ ] `deleteReview` after a single removal, then an upload: `photoNumbers` is `[1]`
- [ ] A Review stored before this change answers `photoNumbers: [1..N]`
- [ ] The repair script leaves a Review with removed Photos alone
- [ ] `CONTEXT.md` (code names, Photo) says how it is stored
- [ ] Tests cover all of this, with the fake ImageKit of the existing tests

## Comments
