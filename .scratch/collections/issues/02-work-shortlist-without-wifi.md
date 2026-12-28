# 02: The Work Shortlist without Wi-Fi

**What to build:** the Work Shortlist holds every Place with an Average rating of at least 4.0 that is good for laptops, whether or not Google mentions Wi-Fi. "See all N on the map" shows the same N.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

**Spec:** `../berlincoffeemap/.scratch/collections/spec-2-collections.md`, the Backend section; decisions in `decisions.md` next to it. Read both first and don't reopen the decisions.

Google's data often says nothing about Wi-Fi, which doesn't mean there is none; the condition hid more than half of the Places. The frontend takes the Shortlist's Feature ids from the server, so it needs no change. The visible effect in production is immediate: more Places under Work and possibly another top five.

This is the rule the work Collections will use too, so it must be in production before the first Collections are published (frontend ticket 17).

A push to `main` deploys the server: push only with the owner's consent. The repository is public.

- [ ] The Work Shortlist's Amenities and Feature ids name only the laptop-friendly one
- [ ] A Place good for laptops without Wi-Fi is on the Shortlist and has it in `shortlistIds`
- [ ] A test shows the Shortlist's total equals `filteredPlaces` with its Feature ids and minimum rating 4
- [ ] The other three Shortlists don't change
- [ ] Comments and docs that describe Work as laptop plus Wi-Fi are updated
- [ ] `npm test` and the type check pass
