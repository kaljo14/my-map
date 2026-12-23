# Cadastre property picker and listing matches

## Property picker done · 23 December 2026

- [x] Local picker verification. The active PostGIS delivery `sofia-68134-20261217` contained 162,542 buildings and 872,355 units. In Chrome, **Tools → Choose a building** opened building `68134.105.59.2` from its footprint. On floor 3, unit `.5` showed 76.5 m² and `.6` showed “Not recorded”. The 1 km tab hid the floor controls and Escape closed the picker.
- [x] Production rollout. The signed-in map now serves `sofia-68134-20261217` with 162,542 buildings and 872,355 units. Both production flags are enabled. The local review write path remains disabled.
- [x] Signed-in Chrome checks. Opened [the reference location](https://lonctus.com/map?lat=42.6859399&lng=23.3239464&zoom=18.5), selected the footprint and verified both floor 3 units. Checked the 1 km view, clearing, Escape, the adjacent building `68134.105.60.3`, the empty-coverage message in Plovdiv and selection after rapid navigation. The rental viewport returned HTTP 200 after the database compatibility repair.

This closes the picker milestone. Matching real listings to confirmed buildings and units is tracked separately in the [rental plan](rental-cadastre-plan.md).

## Local implementation · 17 December 2026

The original picker returned empty collections because the local PostGIS database had no active delivery. The earlier CSV path also discarded floor geometry and accepted only two uses. Local Compose now enables both cadastre flags by default. Production was opt-in at this stage.

The active Sofia snapshot covers the 22 district folders under EKATTE 68134 with building and independent object files in [KAIS Open Data](https://kais.cadastre.bg/bg/OpenData). The Bankya and Novi Iskar folders for this code contained only land parcels and related rights. Separate settlements are outside this snapshot. The date is the download date. Source files have different timestamps.

| Local result | Count |
| --- | ---: |
| Buildings | 162,542 |
| Apartments | 645,699 |
| Commercial units (code 550) | 31,726 |
| Other units | 194,930 |
| All selectable units | 872,355 |
| Units with recorded area | 670,098 |

The import leaves 182 distinct source IDs unmatched after requiring a parent building. Review these on refresh. Never infer a parent by proximity. Keep provider archives outside the app and omit ownership files. See [KAIS import and refresh](cadastre-import.md).

## Current map behavior

1. Open **Choose on map** at zoom 16 or higher. Teal footprints come from the versioned GeoPulse endpoint. Outside coverage the picker reports that no cadastral buildings are available. Only cadastral footprints are shown during selection.
2. Select a building to fit its outline and load its facts and units. The overview gives building use, floor count and approximate footprint area where available.
3. Choose a floor and click a polygon, or choose any property from the list. **All floors** lists every unit and previews one labelled floor at a time. Multi-floor records retain one cadastral ID. The list also resolves overlapping polygons.
4. Verify at 62 Lyuben Karavelov, Sofia. On floor 3 of building `68134.105.59.2`, unit `.5` shows 76.5 m² and `.6` has no recorded area. Switch floors to clear the unit. Switch to the 1 km tab to hide the plan.

## Rental mapping design

Start with the [implementation plan](rental-cadastre-plan.md) and [64-offer review](rental-cadastre-review.md). The local picker shows candidate outlines and verified cards. Reviewers can confirm a building or unit, reject a candidate or reset a decision. Before publishing, verify redistribution terms, coverage dates, field meanings, performance on large blocks and refresh/rollback procedures.

## Matching rules and future rollout

Choose a staged rules-based match. Spatial containment is useful for finding candidates, exact address can narrow the building, and a unit needs its own evidence. A nearest-footprint rule alone would give an answer for every pin in range, including pins placed at neighborhood centers and roads between adjacent buildings.

1. **Collect the evidence.** Prefer an explicit cadastral ID when the source supplies one. Preserve a public street and house number or explicit entrance and unit number only when the portal actually publishes those fields and the integration may reuse them. Treat detail-page and search pins according to their verified precision. Normalize Bulgarian street abbreviations and building numbers, ground and basement levels, and unit use codes. Keep original values available in the review record and allow missing fields.
2. **Find a building.** Validate an explicit building or unit ID against the active dataset and coverage. Otherwise, look up an exact normalized address and use an indexed footprint query to find candidates near a pin, accounting for shared walls, courtyards, and multiple structures at one address. Unique, independently supported results can become building links once the pilot validates the rule. A pin inside one footprint is still a candidate when its precision is approximate. Neighborhood-only offers stay unplaced unless stronger evidence is available. Strong conflicting signals go to review.
3. **Find a unit.** Within the resolved building, accept a validated explicit unit ID or a reviewed match. Test exact entrance and unit number against the dataset before considering that combination eligible for automation. Floor, use, and compatible area are review evidence. Floor and area alone can describe several units, and an offer can include common space or cover more than one unit. Keep such offers at building level until a unit is verified. For the pilot, retain a building-only association for multi-unit offers.
4. **Record the decision.** Store an association against `(source, external_id)` with its building, optional unit, status, evidence, rule version, dataset version, and the matching input fingerprint. Use four outcomes in the pilot: verified unit, linked building, needs review, and unmatched. Record rejected candidates and reviewer decisions so they remain traceable. Offers from different portals can point to the same unit while retaining separate prices, histories, and source URLs.
5. **Re-run safely.** Start with a dry run over current offers and an export for review. Then re-run on changed matching inputs after a successful scrape, and on affected records when a cadastre version changes. Use fingerprint and dataset version checks to prevent a worker from publishing a result for superseded inputs. A price-only observation preserves its link. A material location or identity change flags the existing link for revalidation, including manual decisions. Failed jobs can retry independently of ingestion. Withdrawn offers appear in history if exposed by the UI and disappear from active results.

For example, a shop listing with only an approximate pin and 74 m² may produce two building candidates along the same street. If its published address verifies one building, it can appear on that building’s overview. An explicit verified unit ID or a reviewer’s decision is needed before it appears beneath a specific shop in the dropdown.
