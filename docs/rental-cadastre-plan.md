# Connecting Address.bg and Bulgarian Properties to the Sofia cadastre

## Local release · 17 December 2026

Open **Commercial rentals** in the sidebar. Search by offer ID and choose **Review on cadastre**. The map uses dotted amber outlines for possible buildings. A shared pin or close area is only a lead. Select a building, compare the floor, use and advertised area with the property selector, and follow the original offer link for evidence. In **Choose on map**, the building overview separates nearby pins from confirmed offers. Purple units have a confirmed rental under the active filters.

For offers under **No pin**, the map shows SofiaPlan neighborhood boundaries. 19 offers have a name match. The other two show wider context for Манастирски ливади - изток and Овча купел. The latter shows the named 1 and 2 neighborhoods only. These outlines are search aids. The app never assigns their center to an offer. Use **Find by address or cadastral ID** for indexed Bulgarian address search or an exact four- or five-part identifier. Land listings have neighborhood context only.

### Review decisions

On the local Compose stack, retrieve the reviewer key in a private terminal from the workspace root.

```sh
docker compose exec api cat /tmp/rental-review.key
```

The key rotates on API startup. **Review decision** accepts a reason and the key. Use **Building overview** to confirm only a building. Selecting an individual property changes the action to confirm that unit. Reject a wrong candidate or reset the offer's decisions to undo a link or rejection. Previous decisions remain in rental_reviews. The local role is shared. Production review writes are disabled and would need individual reviewer authentication.

The current data has no trustworthy structured cadastral identifier. Candidate discovery is automatic. Confirmations require independent evidence and a reviewer. No real offers were confirmed during testing.

### What runs after each scan

GeoPulse migrations 000050 and 000051 add the decision log, live resolution and candidate views, and indexed address search. The map requests /api/rental-offers?cadastre=1 and refreshes on visibility changes and every minute while enabled. PostGIS computes the current shortlist on read, avoiding a separate worker and stale candidate cache. The existing filtered offer snapshot supplies counts and cards in both directions. No per-footprint network calls are needed.

Reviews are scoped by source, external ID, active dataset, evidence and revision. Price edits retain decisions. Changes to location evidence or lifecycle invalidate prior decisions. A refresh with a different dataset hides previous links. Late and conflicting submissions return HTTP 409. Coordinate-less confirmed offers use a point inside the building for navigation while the raw observation stays intact.

The Address.bg collector caches optional floor details for pinned listings for 24 hours within the collector container. Bulgarian Properties fills missing floors from the property characteristics. A complete rescan raised floor coverage from 20 to 43 offers. The [updated review](rental-cadastre-review.md) includes the refreshed floors. The earlier baseline below records the design inputs.

## Product decision

Give every collected offer a location status. Let users open a confirmed building or unit from a listing and see the same offer when exploring the cadastre. Keep the portal's original pin available as evidence. Reserve the apartment or shop highlight for a confirmed unit. A reviewer can confirm the building and leave the unit unresolved.

Start with the existing Sofia monthly rental feeds. The [offer review](rental-cadastre-review.md) covers the active records found locally, not the portals' entire inventory. The current snapshot is commercial and land listings. Residential rentals and sales require separate collection scopes. The existing cadastral apartment polygons will work with future residential offers.

## Original audit before detail enrichment

Read-only audit on 17 December 2026 against `sofia-68134-20261217`. Count current observations of active offers once per portal and external ID. Exclude historical baselines. Measure PostGIS geography distance to each footprint within 25 m, before the existing report's five-row limit. This radius is an initial review window, not a measured portal error bound.

| Evidence | Address.bg | Bulgarian Properties | Total |
|---|---:|---:|---:|
| Active offers | 50 | 14 | 64 |
| No pin, including two plots | 21 | 0 | 21 |
| Approximate pin | 29 | 14 | 43 |
| Pin inside or touching a building | 22 | 1 | 23 |
| No building within 25 m of pin | 4 | 3 | 7 |
| Exactly one building within 25 m | 4 | 4 | 8 |
| Multiple buildings within 25 m | 21 | 7 | 28 |
| Both pin and floor | 0 | 7 | 7 |

There are 188 offer–building pairs across 36 pinned offers. One offer has 19 nearby footprints. All 64 have an advertised area, including two ranges. The stored observations have no structured street number, entrance, unit number or cadastral ID. None currently qualifies for automatic confirmation under the rules below.

### Cases to test first

* Address.bg 684895 advertises an 87 m² shop. Its pin falls on building 68134.4359.408.1, which has an 85.5 m² commercial unit. Two more buildings are within 25 m. Review the premises and address before linking.
* Address.bg 717088 advertises a 27 m² shop. The only unit within 3% of its area in the footprint under the pin is a 27.2 m² apartment on floor 6. Flag the use conflict. Do not select this unit automatically.
* Bulgarian Properties 92107 and 92108 share the exact same pin. Both have a single nearby building 13.7 m away. They advertise 30 and 36 m² respectively. Keep the offers independent and flag the repeated location.
* Bulgarian Properties 77076 and 91052 advertise office area ranges. Offer a building link if confirmed and keep the range intact. Avoid comparing the lower bound with one unit.
* Address.bg 702484 and 707499 are plots. Mark them as land. A future parcel layer could support them.

## User experience

| Entry point | Behavior |
|---|---|
| Rentals sidebar and popup | Show a location badge and one primary action. **Open unit** fits the building, opens the correct floor and selects the property. **Open building** opens the overview. **Approximate pin** centers the original marker. **Location unknown** keeps the offer accessible in the list. |
| Cadastral map | With rentals enabled, show a count on linked buildings in the viewport. One count per active portal offer, including unit links. Use a distinct symbol for approximate pins. Avoid rendering a second rental marker for a linked offer. Preserve the cadastre-only picker. |
| Building overview | Separate building-only offers from offers tied to units. Selecting a unit-linked card opens that floor. Reuse source, monthly rent, VAT, range, last seen, original URL and rent history. Respect portal, use, area and rent filters. |
| Floor and unit | Mark units with verified offers on the displayed floor. Show only that unit's offers in its details. Keep listed area and recorded area separately labelled. An empty list means no verified offers in the current filters. |
| Reviewer view | Show original pin, candidate outlines, distance, supporting fields, conflicts and source link. Allow selecting another building outside the shortlist, confirming a building, confirming a unit, rejecting a candidate, undoing or leaving unresolved. Require a reason and evidence for a confirmation. |

For a confirmed offer without a pin, derive the navigation point from the building with ST_PointOnSurface. Keep the original coordinates null. For multi-floor units open the confirmed floor when supplied, otherwise show a recorded floor and list the others. If a link is stale, remove its highlight and offer a retry. Never silently substitute the closest property.

## How to decide a match

1. **Collect evidence.** Keep raw values alongside normalized values, origin, capture time and precision. Extract only public property-specific details the source allows. Exclude agency addresses, agent contact information, nearby landmarks described as addresses and private details. Keep unknown fields null.
2. **Normalize.** Match within Sofia using municipality, district aliases in Bulgarian and English, street type and name, number including letter suffixes, block, entrance, floor and unit number. Preserve distinctions such as 12 and 12А. Map ground and basement labels explicitly. Keep original floor labels when numbering conventions differ. Treat a cadastral ID suffix as an identifier, never as the advertised door number.
3. **Find buildings.** Look up a validated cadastral ID and normalized exact address independently of pin availability. Add spatial candidates and deduplicate by building ID. Prefer exact identifiers, then full addresses, containment, distance and supporting facts. Flag conflicting addresses, repeated pins, multiple entrances and conflicting IDs. Preserve all tied candidates. A reviewer can widen the search explicitly.
4. **Find units within each plausible building.** Compare published unit ID, entrance and door, floor, use and area. Measure the absolute and relative area differences only for comparable single areas. Display the difference and missing evidence. Treat common areas, renovations, multiple premises, missing apparea and ranges as uncertainty. Use the existing 3% comparison only as a review hint. Never use a polygon's calculated area as recorded area.
5. **Decide.** An explicit property identifier from a trusted property field can auto-link only when valid in the active dataset, with the correct parent and no conflicting evidence. An exact building ID verifies only the building. In the first release all other links require review. A unique full address plus corroboration is the next building rule to evaluate. An approximate pin alone always stays approximate.
6. **Keep portals independent.** Two offers may point to the same unit with separate rent histories. Preserve the existing cross-portal similarity hint. Never copy a link from a potential duplicate or infer a unit from the other portal's asking rent.

## Original design and rollout criteria

### 1. Improve the source records and run a dry review

* In GeoPulse, extend scraper fixtures, observation validation and ingestion together. Address.bg currently calls detail_page only when the search result lacks coordinates. This explains why all 29 pinned offers lack a floor. Test detail enrichment for new or changed pinned offers, cache results and respect source limits. A detail failure must not withdraw a valid search result.
* Bulgarian Properties currently uses the Sofia shops catalogue and listing-page coordinates. Preserve area ranges, repeated coordinates, floor labels and any explicitly published building clues. Measure both sources separately before changing search radii.
* Extend cmd/cadastre/review.go to count candidates before truncation, distinguish plots, record repeated coordinates and show candidate unit evidence. Keep current listing ingestion independent of cadastre availability. Backfill all active offers and compare against the [review snapshot](rental-cadastre-review.md).

### 2. Store decisions and maintain them

* Add a versioned migration in GeoPulse. Keep one current resolution per (source, external_id) referencing offers. Store status, dataset ID, optional building and unit IDs, observation ID, evidence fingerprint, rule version, decision method, reviewer and timestamp. Use composite foreign keys to enforce dataset and parent consistency. Index by dataset/building and dataset/building/unit. Support multiple offers per unit.
* Store candidates separately from confirmed links. Keep append-only decision history including rejections, evidence and reversals. Scope a rejection to the candidate and evidence version. Limit writes to authorized reviewers. Guests can read public confirmed fields only.
* Use statuses pending, land, unlocated, approximate, needs_review, building_confirmed and unit_confirmed. A rejection removes a candidate without discarding the offer. Keep lifecycle separate. A confirmed building may coexist with pending unit candidates.
* After each complete source scan enqueue changed evidence. Fingerprint location, address, ID, floor, area, use and precision. Exclude price and scan time. Recheck the active version and fingerprint at write time. Retry safely, preserve reviews through price-only changes, and quarantine conflicting updates. Hide withdrawn offers immediately while retaining history. Revalidate reappearing offers and refresh links on dataset activation. Retired IDs return to review.

### 3. Connect the API and interface

* Add an optional location resolution to /api/rental-offers in internal/handler/address_offers.go. Include public status, version, confirmed IDs, navigation point and floor hint. Keep the original pin and source identity untouched. Reuse existing cards and histories by joining on source and external ID.
* Add confirmed counts or IDs to the bounded building query and fetch linked offers on building selection. Group by building and optional unit. Use a bulk join, avoid one network request per footprint, and apply the same filters to counts and cards. Return no links for a mismatched dataset version.
* In my-map update adresLocations.ts, useAdresLocationsLayer.ts and AddressOffers.vue to classify offers by resolved location before testing raw coordinates. Route sidebar and popup actions through InteractiveMap.vue. The rental click handler currently ignores clicks while picking. Keep that protection and handle offer selection inside the picker explicitly.
* Add a versioned selection target to BuildingPicker.vue and CadastralProperty.vue. Load by ID even outside the viewport, wait for the intended building details, then select the floor and unit. Cancel stale navigation on rapid clicks. Keep normal manual selection, clear and 1 km mode working.

### 4. Release checks

First ship the read-only review and building confirmation workflow. Review all eight single-candidate cases and the examples above, then the remaining cases. Next deliver both directions of navigation and verified unit cards. Enable automatic rules separately after evaluating independently confirmed examples for each portal. Track precision and coverage separately at building and unit level, unresolved reasons, false positives, stale links and review reversals. Do not present an arbitrary score as a probability.

The pilot passes when every source offer has exactly one status, uncertain listings remain accessible, a verified building and a verified unit can each be opened in both directions, and a shared pin cannot merge two offers. Exercise an unpinned confirmed address, ambiguous unit, price-only edit, withdrawal, reappearance, replacement dataset and rapid navigation on mobile and desktop. Use labelled test fixtures when real evidence is absent. Disable new link display independently of ingestion and the cadastral picker if regressions appear.
