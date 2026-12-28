# 05: The Collections queries

**What to build:** a client can ask how many Places each of the 28 Collections has, and get the full list of any one of them, ready to show: with weekly opening hours, Features and the caller's own Favorites and Ratings.

**Blocked by:** 04 (The Ortsteil of a Place)

**Status:** resolved

**Spec:** `../berlincoffeemap/.scratch/collections/spec-2-collections.md`, the Backend section; decisions in `decisions.md` next to it. Read both first and don't reopen the decisions.

A Collection is every visible Place in one Ortsteil with the theme's Feature and an Average rating of at least 4.0. Themes: work → `laptopFriendly`, breakfast & brunch → `breakfastBrunch`, dog friendly → `dogsAllowed`, outdoor seating → `outdoorSeating`. Which Collections are published is the frontend's rule; the server knows nothing about it.

Reuse the filtering code behind `filteredPlaces` rather than copying it. Lists don't carry hours or Features today; add them here without slowing the existing lists.

Counts on 2026-12-28, for a sanity check only (not for tests): 19 for work in Friedrichshain, 43 for breakfast in Kreuzberg, 52 for outdoor seating in Prenzlauer Berg.

A push to `main` deploys the server: push only with the owner's consent. The repository is public.

- [x] A summary query returns all 28: Ortsteil (id, name, Neighborhood), theme, total
- [x] It doesn't run a query per Collection, and may be cached for a few minutes; it holds nothing personal
- [x] A second query returns one Collection's Places and total, all of them, by Average rating, then Rating count, then name
- [x] An unknown Ortsteil or theme is a `BAD_USER_INPUT` error
- [x] Closed Places are left out; so is a Place whose Average rating is 3.96, although it shows as 4.0
- [x] Each Place has weekly hours, Features, and the caller's own Favorite and Rating
- [x] Tests show that the list's length, its total and the summary's number agree
- [x] A test shows that in Friedrichshain-Kreuzberg a theme's two Collections add up to its Shortlist's total (for work, once ticket 02 is in)
- [x] GraphQL types are regenerated and committed; `npm test` and the type check pass
- [x] Deployed, and the summary compared with the counts above in production

## Comments

**2026-12-28, implemented.** `collections` returns 28 rows of `ortsteil`, `theme`, `total`; `collection(ortsteil: ID!, theme: ID!)` returns `total` and `places`. Both are in `src/graphql/resolvers/collectionsResolver/` and use the filtering code of `filteredPlaces`. Theme ids are those of `ShortlistId`. Tests: `tests/collections.test.ts`.

Checked before the deploy: the Places of the public API (read only), filtered by each theme's Feature and minimum rating 4 and sorted into Ortsteile by the built module, give exactly the 28 numbers in `decisions.md`. The new queries themselves have not run in production.

Small decisions:

- The themes are the rows of `SHORTLISTS`, not a second list. A new Shortlist therefore also adds a theme, seven more Collections; the comment there says so.
- The summary, the list and the Shortlists run the same condition, the theme's Amenities. It finds the same Places as the theme's Feature.
- The summary is cached for 5 minutes in the server's memory, so for that long it can differ from a list just asked for.
- `collection` first finds the Places in the Ortsteil by coordinates, then reads Reviews for those only. The stored Neighborhood isn't consulted: a Place with a wrong one is still in the right Collection.
- Hours and Amenities are read only when asked for with `withDetails`; the other lists don't ask.
- `ortsteil` stays null on a Collection's Places: the caller already knows it.
- Review found one repeated mapping, removed. It also noted, as in tickets 01 and 04, that test files repeat the ApolloServer `run()` helper, left as is, and that `collection` and `collections` are close names; those are given.

Still open: the deploy and the comparison in production.

**2026-12-28.** Deployed as `1e52129` and checked by a script through the public API. The site then in production was checked by sending its own queries, not in a browser.
