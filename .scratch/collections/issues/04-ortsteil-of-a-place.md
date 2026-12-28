# 04: The Ortsteil of a Place

**What to build:** the `place` query tells which of the seven Ortsteile a Place stands in, worked out from its coordinates. Nothing is written to the database, so new and moved Places are right by themselves.

**Blocked by:** 03 (Confirm the licence of the Ortsteil boundaries)

**Status:** ready-for-agent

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

- [ ] One module holds the seven boundaries and answers which Ortsteil a point is in, or none
- [ ] The source, date and licence are recorded next to the data
- [ ] Areas with several parts and with holes are handled
- [ ] Tests cover points well inside, just inside and just outside a boundary, and a point on a shared one, which always gets the same single Ortsteil
- [ ] `place` returns the Ortsteil's id and name, null outside the seven
- [ ] The boundary data is in the build that is deployed
- [ ] GraphQL types are regenerated and committed; `npm test` and the type check pass
