# 04: The Ortsteil of a Place

**What to build:** the `place` query tells which of the seven Ortsteile a Place stands in, worked out from its coordinates. Nothing is written to the database, so new and moved Places are right by themselves.

**Blocked by:** 03 (Confirm the licence of the Ortsteil boundaries)

**Status:** resolved

**Spec:** `../berlincoffeemap/.scratch/collections/spec-2-collections.md`, the Backend section; decisions in `decisions.md` next to it. Read both first and don't reopen the decisions.

An Ortsteil is smaller than a Neighborhood: Friedrichshain-Kreuzberg holds two. The definition is in the frontend repo's `CONTEXT.md`; add the term to this repo's `CONTEXT.md` too.

| id | Name | Neighborhood |
|---|---|---|
| `mitte` | Mitte | Mitte |
| `charlottenburg` | Charlottenburg | Charlottenburg-Wilmersdorf |
| `prenzlauer-berg` | Prenzlauer Berg | Pankow |
| `kreuzberg` | Kreuzberg | Friedrichshain-Kreuzberg |
| `friedrichshain` | Friedrichshain | Friedrichshain-Kreuzberg |
| `neukoelln` | Neukölln | Neukölln |
| `schoeneberg` | Schöneberg | Tempelhof-Schöneberg |

A push to `main` deploys the server: push only with the owner's consent. The repository is public.

- [x] One module holds the seven boundaries and answers which Ortsteil a point is in, or none
- [x] The source, date and licence are recorded next to the data
- [x] Areas with several parts and with holes are handled
- [x] Tests cover points well inside, just inside and just outside a boundary, and a point on a shared one, which always gets the same single Ortsteil
- [x] `place` returns the Ortsteil's id and name, null outside the seven
- [x] The boundary data is in the build that is deployed
- [x] GraphQL types are regenerated and committed; `npm test` and the type check pass

## Comments

**2026-12-28, implemented.** `PlaceProperties.ortsteil: Ortsteil` (`id`, `name`, `neighborhood`), filled by `place` only; lists leave it null, and the schema says so. The lookup is `ortsteilAt` in `src/geography/ortsteile.ts`; the boundaries, with their source, date and licence, are in `ortsteilBoundaries.ts` beside it. Tests: `tests/placeOrtsteil.test.ts`.

Checked by running the built module over the Places of the public API (read only): the counts by Ortsteil are exactly those of "All Places" in `decisions.md` (77, 71, 67, 64, 50, 47, 45).

Small decisions:

- The boundaries are a `.ts` module, not `.json`: `tsc` puts it into `dist`, which is what gets deployed, with no copy step or JSON import. Checked in `dist` after `npm run build`.
- They are stored as published, about 200 KB, not simplified. Neighbours share the very same border points; simplifying each apart would open gaps and overlaps. A lookup takes well under a millisecond.
- A point on a shared border goes to one side by the even-odd rule, not by the order of the list. At four corners where an Ortsteil outside the seven also meets two of ours, the point goes to that one, so `place` returns null there. Still one Ortsteil, always the same.
- None of the seven has a hole or a second part today; both are handled, and tested on made-up areas.
- Review noted, as in ticket 01, that test files repeat the ApolloServer `run()` helper. Left as is for the same reason.

Still open: the deploy and a check in production.
