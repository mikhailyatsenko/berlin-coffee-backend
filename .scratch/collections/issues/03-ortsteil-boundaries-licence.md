# 03: Confirm the licence of the Ortsteil boundaries

**What to build:** certainty that Berlin's official Ortsteil boundaries may be stored in this public repository, and on what terms.

**Blocked by:** None (can start immediately)

**Status:** resolved

**Spec:** `../berlincoffeemap/.scratch/collections/spec-2-collections.md`, the Backend section; decisions in `decisions.md` next to it. Read both first and don't reopen the decisions.

Source: the `alkis_ortsteile` WFS at gdi.berlin.de, published by the state of Berlin. An agent can find the licence text; the owner makes the decision.

If the terms don't allow it, note that here and stop: ticket 04 then needs another source of official boundaries.

- [x] The dataset's licence is found on the official Berlin open data page, with a link and the date checked
- [x] It is clear whether the file can be redistributed and changed (cut to seven Ortsteile, simplified)
- [x] The attribution text is written down here, or a note that none is required
- [x] The owner has said yes or no in Comments

## Comments

**2026-12-28.** The licence is Datenlizenz Deutschland – Zero – Version 2.0 (`dl-de/zero-2-0`, https://www.govdata.de/dl-de/zero-2-0), as stated by the official service itself in its [GetCapabilities](https://gdi.berlin.de/services/wfs/alkis_ortsteile?SERVICE=WFS&REQUEST=GetCapabilities), checked on 2026-12-28. The data may be copied, changed (cut to seven Ortsteile, simplified) and redistributed without conditions; no attribution is required. The owner said yes. Ticket 04 still records the source, date and licence next to the data.
