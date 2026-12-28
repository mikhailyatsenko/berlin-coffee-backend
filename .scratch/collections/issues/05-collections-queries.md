# 05: The Collections queries

**What to build:** a client can ask how many Places each of the 28 Collections has, and get the full list of any one of them, ready to show: with weekly opening hours, Features and the caller's own Favorites and Ratings.

**Blocked by:** 04 (The Ortsteil of a Place)

**Status:** ready-for-agent

**Spec:** `../berlincoffeemap/.scratch/collections/spec-2-collections.md`, the Backend section; decisions in `decisions.md` next to it. Read both first and don't reopen the decisions.

A Collection is every visible Place in one Ortsteil with the theme's Feature and an Average rating of at least 4.0. Themes: work → `laptopFriendly`, breakfast & brunch → `breakfastBrunch`, dog friendly → `dogsAllowed`, outdoor seating → `outdoorSeating`. Which Collections are published is the frontend's rule; the server knows nothing about it.

Reuse the filtering code behind `filteredPlaces` rather than copying it. Lists don't carry hours or Features today; add them here without slowing the existing lists.

Counts on 2026-12-28, for a sanity check only (not for tests): 19 for work in Friedrichshain, 43 for breakfast in Kreuzberg, 52 for outdoor seating in Prenzlauer Berg.

A push to `main` deploys the server: push only with the owner's consent. The repository is public.

- [ ] A summary query returns all 28: Ortsteil (id, name, Neighborhood), theme, total
- [ ] It doesn't run a query per Collection, and may be cached for a few minutes; it holds nothing personal
- [ ] A second query returns one Collection's Places and total, all of them, by Average rating, then Rating count, then name
- [ ] An unknown Ortsteil or theme is a `BAD_USER_INPUT` error
- [ ] Closed Places are left out; so is a Place whose Average rating is 3.96, although it shows as 4.0
- [ ] Each Place has weekly hours, Features, and the caller's own Favorite and Rating
- [ ] Tests show that the list's length, its total and the summary's number agree
- [ ] A test shows that in Friedrichshain-Kreuzberg a theme's two Collections add up to its Shortlist's total (for work, once ticket 02 is in)
- [ ] GraphQL types are regenerated and committed; `npm test` and the type check pass
- [ ] Deployed, and the summary compared with the counts above in production
