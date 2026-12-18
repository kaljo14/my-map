# Sofia retail monitoring

Goal — review new offers, reductions, returns, withdrawals, watched matches and portal health in under a minute. Keep the existing map accessible, with commercial rentals as the default. Keep apartment sale totals separate from monthly rents.

## Delivery tracker

Check off only verified work. Record verification and remaining limitations below.

### 1. Overview and Activity
- [x] Open the guest workspace on Overview and preserve direct map access.
- [x] Read completed scan events with stable IDs, observed times, old and new terms. Count offers per portal, including unplaced offers. Distinguish missing, withdrawn, historical and relisted.
- [x] Show active inventory, clickable change counts, recent activity and portal health. Preserve filters between counts and feed.
- [x] Support since last visit, today in Sofia, rolling periods and custom dates. Filter activity by source, type, area, price, location and change.
- [x] Add review controls, unread counts, listing details, history, original links and map navigation.
- [x] Show manual additions and latest edits separately from portal offers.
- [ ] Record a full manual edit history going forward. There are no earlier revisions to reconstruct.

### 2. Map and property details
- [x] List, split and full map modes with shared selection and filters. Keep unplaced offers accessible.
- [x] Price labels, clusters, change markers and hover linkage. Separate optional geographic layers.
- [x] Property drawer with timeline, location confidence, possible matches, neighborhood context and notes.

### 3. Watchlist
- [x] Watch individual offers and named searches. Show unread matches.
- [x] Save drawn areas as part of named searches in this browser.
- [ ] Sync preferences per account across devices.

### 4. Analytics
- [x] Compare arrivals, withdrawals and price movements by neighborhood over time with drill-downs.
- [x] Show portal totals per scan, neighborhood medians, the middle 50% of priced offers, observed spans and scan coverage.
- [ ] Add a full historical active inventory series, price histograms, explicit missing-slot markers and VAT segmentation. Scan totals count observed rows and can differ from lifecycle inventory.

### 5. Notifications
- [x] Opt-in watchlist alerts on refresh. Deduplicate event IDs in this browser.
- [ ] Verify the daily summary across a Sofia day boundary. The first visible refresh on a new day triggers it.
- [ ] Configure background delivery and test retries before enabling any external notification channel.

### 6. Business monitoring
- [ ] Validate recurring business data and closure evidence before displaying openings or closures.

## Release checks
- [x] Test empty, failed, running and stale sources. Never represent a failed fetch as zero activity.
- [ ] Check repeated changes, different VAT bases, unplaced offers, same IDs across portals, withdrawal scan time and no rent/sale mixing.
- [x] Verify desktop and phone layouts, local map access and browser persistence.
- [ ] Complete keyboard and signed-in testing, Bulgarian translation and production verification.
- [x] Run frontend tests and build, Go tests and a local smoke test.
- [ ] Time a daily review with a user.

## Progress log

- 2026-12-18 — Baseline reviewed. GeoPulse stores offer events. The map sidebar currently compares only the latest two terms for active offers. Manual records expose creation and last edit times.

- 2026-12-18 — Local release at /monitor. The existing map is at /map. The monitor uses the opt-in activity=1 response from rental-offers or sale-offers. Withdrawals use the transition run timestamp. The feed uses observed terms for price changes and current listing attributes for property filters. All events currently load in one response. Add server pagination and aggregates if response size grows.
- 2026-12-18 — Frontend build and 32 tests passed. GeoPulse go test ./... passed. Compose smoke checks validated event identities, ordering, locations, histories and map tiles. Observed 75 active commercial offers with 32 unplaced, and 910 apartment offers with 706 unplaced during testing. These are sample counts from the local database, not fixed targets.
- 2026-12-18 — Chrome checks covered navigation, detail drawer, watch and review, saved polygon reload, analytics drill-down, market switch and 390px layout. Mocked empty, stale and failed responses, a watched price reduction, duplicate refresh and an outage after success. Real local scans contained first observations and detail changes. Further lifecycle tests need fixtures for withdrawal and relisting.
