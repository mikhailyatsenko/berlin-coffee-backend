# 01: Features are called what the site calls them

**What to build:** the labels of two Features in the catalogue change, so that Filters, chips, Collections and a Neighborhood's page use one name for one thing.

**Blocked by:** none

**Status:** resolved

## Why

The same thing has three names on the site: "Dogs allowed" in Filters and on a Place page, "Dog-friendly" in the chips and Collections, "Dog friendly" on a Neighborhood's page; "Good for laptops", "Laptop-friendly" and "Work". The first of each comes from `src/amenities/features.ts`, which the site shows as it is. The frontend changes its own in its ticket 09.

## Decisions

- `laptopFriendly`: label "Laptop-friendly" (was "Good for laptops").
- `dogsAllowed`: label "Dog-friendly" (was "Dogs allowed").
- Ids, Amenities, groups, their labels (the group stays "Work") and the order do not change: ids are in addresses people have saved.
- `amenities` and `synonyms.ts` hold Google's own spellings ("Dogs allowed", "Good for working on laptop"): leave them.
- Nothing else in the API changes, so the site now in production keeps working.

## Acceptance criteria

- [x] `featureGroups` and a Place's `features` return the new labels (a test), with the same ids
- [x] `filteredPlaces(featureIds)` and the Shortlists find the same Places as before (existing tests pass untouched)
- [x] `npm run generate` changes nothing

## Comments

Implemented: two labels in `src/amenities/features.ts`; the tests are in `tests/featureCatalogue.test.ts`.

- One existing test outside the catalogue's own, "each Place has its weekly hours and Features" in `tests/collections.test.ts`, compares the label itself, so its expected text changed. Every test of which Places are found passes untouched.
- The glossary's example of a Collection in `CONTEXT.md` now says "Dog-friendly in Kreuzberg", to match the one name. The frontend's `CONTEXT.md` was not touched.
