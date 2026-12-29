# 01: A failed ImageKit lookup doesn't hide a Place's photos for 30 minutes

**What to build:** when ImageKit can't list a Place's photos, `place` answers without them this once and asks again soon, instead of remembering "no photos" for 30 minutes.

**Blocked by:** none

**Status:** resolved

## Why

`getPlaceImages` in `src/utils/imagekit.ts` catches every error and returns `[]`; `src/graphql/resolvers/placeResolver/placeResolver.ts` caches that `[]` under `images:<placeId>` for 30 minutes. On 2026-12-29 a quick walk over all Places made ImageKit refuse requests, and 108 Places came back without photos although 107 of them have `main.jpg` on the CDN. Hours later one of them (`6b2d32a39bdf7b6e30164167`, Handbestand) still came back with `images: []`, while its `places-main-img/<id>/main.jpg` answers 200. Whether ImageKit fails or lists an empty folder there is not known.

## Decisions

- An error is not an empty list: the lookup lets the caller tell them apart (as `listReviewPhotoNames` already does), and a failure is logged with its cause.
- `place` never fails because of ImageKit. After a failed lookup it returns the last list it knew for that Place, if there is one, otherwise `[]`.
- A failure is not cached as a result. So that an outage doesn't send ImageKit a request for every visit, the next attempt for that Place may wait a short time, at most 1 minute.
- An empty list from a successful lookup is kept briefly too (at most 5 minutes): nearly every Place has photos, so an empty list is more likely a slip than the truth. A list with photos stays cached for 30 minutes as now.
- Simultaneous requests for one Place share one lookup if that is simple with the current cache; otherwise leave it.
- The schema doesn't change. The frontend falls back to `main.jpg` by itself; that is a ticket of its own there.

## Acceptance criteria

- [x] A failed lookup is not cached for 30 minutes: the next request after the short wait asks ImageKit again and returns the photos
- [x] With an earlier list known, a failed lookup returns that list
- [x] `place` answers normally, with `images: []`, when ImageKit fails and nothing is known
- [x] A successful non-empty list is still cached for 30 minutes
- [x] Other users of `src/utils/imagekit.ts` and the shared rate limit behave as before
- [x] Tests cover these cases without calling ImageKit
- [ ] After the deploy: Places that have photos show them (checked by the release script on one Place, never on many)

## Comments

- 2026-12-29: Done on `fix/place-photos-outage`. The caching moved from the resolver to `src/graphql/resolvers/placeResolver/services/placeImagesService.ts`; `getPlaceImages` now throws. Small decisions:
  - Waits: 30 seconds after a failure, 4 minutes after an empty list, 30 minutes after a list with photos.
  - The last known list is the last one with photos. An empty list doesn't replace it, since it is more likely a slip. If photos really were removed, they can come back in the answer while ImageKit fails. It is kept in memory, so a restart forgets it.
  - Simultaneous requests for one Place share one lookup. So that a lookup ImageKit never answers can't hold up every later request, it is given up after 10 seconds and counts as failed.
  - The log names the HTTP status, which the SDK hides from a printed error. It will tell whether ImageKit fails for a Place such as Handbestand; an empty list isn't logged.
  - Not changed: `awaitRateLimit` spaces calls made one after another, but calls that arrive together wait the same time and then go out at once. That may be part of why ImageKit refused the quick walk; the ticket keeps the rate limit as it is.
  - Tests: `tests/placeImages.test.ts`, through `place` with a fake ImageKit. Not checked in a browser: there is no frontend change, and the running local backend has the old build.
