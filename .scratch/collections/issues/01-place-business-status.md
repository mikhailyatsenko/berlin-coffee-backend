# 01: A Place says whether it is closed

**What to build:** the `place` query tells the client whether a Place is operational, temporarily closed or permanently closed, so that its page can say so. Clients that don't ask notice nothing.

**Blocked by:** None (can start immediately)

**Status:** resolved

**Spec:** `../berlincoffeemap/.scratch/collections/spec-1-seo-base.md`, the Backend section; decisions in `decisions.md` next to it. Read both first and don't reopen the decisions.

The Google sync already stores the status; the API doesn't expose it. Places with either closed status are hidden from every list, but `place` returns them, and must go on doing so.

The frontend turns `NOT_FOUND` and `BAD_USER_INPUT` from `place` into a 404 page, so these two codes become part of the contract.

A push to `main` deploys the server: push only with the owner's consent. The repository is public.

- [x] `PlaceProperties` has a nullable business status enum: operational, closed temporarily, closed permanently
- [x] `place` fills it; a Place with no stored status is operational
- [x] Lists leave it null, and the schema description says so, as it does for other single-Place fields
- [x] `place` still returns closed Places with their Reviews
- [x] A test holds the error codes: `NOT_FOUND` for an unknown id, `BAD_USER_INPUT` for a malformed one
- [x] Nothing is removed or renamed; no data migration
- [x] Tests run through the resolver against the throwaway mongod; GraphQL types are regenerated and committed; `npm test` and the type check pass
- [x] Deployed, and one closed Place checked in production through the public API

## Comments

**2026-12-28, implemented.** `PlaceProperties.businessStatus: BusinessStatus` (`OPERATIONAL`, `CLOSED_TEMPORARILY`, `CLOSED_PERMANENTLY`), filled by `place` only. Tests: `tests/placeBusinessStatus.test.ts`, through a real ApolloServer.

Small decisions:

- A stored status outside the three values (Google may add new ones) reads as `OPERATIONAL`. Lists already show such a Place, and an enum error in `place` would be worse for the client.
- The two closed statuses are now listed once, in `src/models/Place.ts`; the visibility filter, `place` and the Google sync share them.
- `place` already returned closed Places and both error codes; only tests were added for that.
- Review also noted that several test files repeat the same ApolloServer `run()` helper. Left as is: moving it to `tests/support/` touches tests outside this ticket.

Still open: the deploy and the production check of a closed Place.

**2026-12-28.** Deployed as `1e52129` and checked by a script through the public API. The site then in production was checked by sending its own queries, not in a browser.
