# 02: The Work Shortlist without Wi-Fi

**What to build:** the Work Shortlist holds every Place with an Average rating of at least 4.0 that is good for laptops, whether or not Google mentions Wi-Fi. "See all N on the map" shows the same N.

**Blocked by:** None (can start immediately)

**Status:** resolved

**Spec:** `../berlincoffeemap/.scratch/collections/spec-2-collections.md`, the Backend section; decisions in `decisions.md` next to it. Read both first and don't reopen the decisions.

Google's data often says nothing about Wi-Fi, which doesn't mean there is none; the condition hid more than half of the Places. The frontend takes the Shortlist's Feature ids from the server, so it needs no change. The visible effect in production is immediate: more Places under Work and possibly another top five.

This is the rule the work Collections will use too, so it must be in production before the first Collections are published (frontend ticket 17).

A push to `main` deploys the server: push only with the owner's consent. The repository is public.

- [x] The Work Shortlist's Amenities and Feature ids name only the laptop-friendly one
- [x] A Place good for laptops without Wi-Fi is on the Shortlist and has it in `shortlistIds`
- [x] A test shows the Shortlist's total equals `filteredPlaces` with its Feature ids and minimum rating 4
- [x] The other three Shortlists don't change
- [x] Comments and docs that describe Work as laptop plus Wi-Fi are updated
- [x] `npm test` and the type check pass

## Comments

**2026-12-28, implemented.** The `work` row in `src/amenities/shortlists.ts` names only "Good for working on laptop" and `laptopFriendly`. `total`, `shortlistIds` and the link to the map follow from it. `npm test`: 412 of 412; the type check is clean.

Small decisions:

- No Shortlist has two Amenities any more, so the test "a Place qualifies only with all Amenities of the set" became "Work takes a Place good for laptops, whether or not it has Wi-Fi". The rule itself stays in the code; `tests/filteredPlaces.test.ts` still covers it for the `additionalInfo` filter, but nothing covers it for `shortlistIds`. Add a test with the next Shortlist of several Amenities.
- The two older tickets that describe Work with Wi-Fi keep their text and gained a dated note pointing here.
- Review found nothing to fix. It noted that mocks in the frontend's `NeighborhoodPage.test.tsx` still give Work `['laptopFriendly', 'wifi']`: harmless, and left alone as it is another repository.

Still open: the deploy. It must be in production before the first Collections are published (frontend ticket 17).
