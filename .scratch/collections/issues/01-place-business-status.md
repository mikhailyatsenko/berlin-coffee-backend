# 01: A Place says whether it is closed

**What to build:** the `place` query tells the client whether a Place is operational, temporarily closed or permanently closed, so that its page can say so. Clients that don't ask notice nothing.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

**Spec:** `../berlincoffeemap/.scratch/collections/spec-1-seo-base.md`, the Backend section; decisions in `decisions.md` next to it. Read both first and don't reopen the decisions.

The Google sync already stores the status; the API doesn't expose it. Places with either closed status are hidden from every list, but `place` returns them, and must go on doing so.

The frontend turns `NOT_FOUND` and `BAD_USER_INPUT` from `place` into a 404 page, so these two codes become part of the contract.

A push to `main` deploys the server: push only with the owner's consent. The repository is public.

- [ ] `PlaceProperties` has a nullable business status enum: operational, closed temporarily, closed permanently
- [ ] `place` fills it; a Place with no stored status is operational
- [ ] Lists leave it null, and the schema description says so, as it does for other single-Place fields
- [ ] `place` still returns closed Places with their Reviews
- [ ] A test holds the error codes: `NOT_FOUND` for an unknown id, `BAD_USER_INPUT` for a malformed one
- [ ] Nothing is removed or renamed; no data migration
- [ ] Tests run through the resolver against the throwaway mongod; GraphQL types are regenerated and committed; `npm test` and the type check pass
- [ ] Deployed, and one closed Place checked in production through the public API
