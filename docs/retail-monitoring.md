# Sofia retail monitoring

Goal — review new offers, reductions, returns, withdrawals, watched matches and portal health in under a minute. Keep the existing map accessible, with commercial rentals as the default. Keep apartment sale totals separate from monthly rents.

## Local verification on 24 December 2026

The local test snapshot contained listing observations through 19 December.

- **Search and inventory.** In Overview or Listings, choose Shop, Office, Food service or Warehouse. Search for rental shops from 50 to 150 m² at up to €2,000 per month. Overview and Analytics counted 205 offers, matching 205 distinct portal and offer ID pairs across five inventory pages. Of these, 200 had no saved coordinates. Filters remain available for residential offers.
- **Scan evidence.** Overview uses server totals independently of the eight event cards. No completed scan, an initial inventory, a quiet period and a failed refresh have separate states. Cards show last observation, comparable asking terms, location evidence and missed scans. Open a listing for the successful portal scan time. The previously timing-out Лозенец sale filter returned HTTP 200 on 15 local runs with a median of 135 ms. The grouped-ad test switches the displayed ad from €205,000 to €150,000 without creating a price cut. Historical aggregate events can still change with the selected primary ad.
- **Follow-ups.** Choose a call, verification or visit and a Sofia date in the listing details. Watchlist orders the next action per source ad by date across search filters. Mark it done to remove it. Overview links to due or overdue tasks. Tasks use browser storage separated by account and market. They stay out of shared URLs and alert requests. Clearing site data removes them. There is no cross-device sync or external reminder delivery.
- **Comparison.** Two to five pins show four categories within 500 m straight-line distance. The 20 counts for five test pins matched a separate PostGIS spherical distance check on records marked operational. Expand a pin for names, distances and dates. The latest local observations per category ranged from November 2025 to April 2026. A zero means no qualifying records in that sample. Verify trading status in the field.

The Vue build and 113 frontend tests passed. Local Chrome checked the guest monitor at desktop and phone widths, saved and reopened a follow-up, and restored two- and five-pin comparisons with local place data and an empty test basemap. Go and disposable PostGIS checks covered the market reads and ingestion. Signed-in production, live basemap delivery and field coverage still need verification.

### Price monitoring and scan history

The second local pass included 119 frontend tests, the production build, Go tests with disposable PostGIS, and the ingestion integration with 55 scraper tests.

- **Listings.** Open a listing and scroll to Asking history. The first and last fixed EUR asks refer to the same ad and comparable terms. The number of days uses Sofia calendar dates. A cut followed by a rise can leave the net change at zero. Single observations and incomparable terms have no summary. Chrome checked a €180,000 to €175,000 sale ask, a same-day cut and a €3,900 per month shop observed without changes. A change from 86 to 93 m² correctly excluded the price comparison.
- **Analytics.** The price cuts card counts edits and distinct listings separately. A database test returned 12 cuts on 11 listings with ten rows in the largest reductions table. Historical charts, the scan calendar and daily CSV distinguish missing, incomplete and unsupported samples from zero observed matches. The export includes priced sample, latest scan in Sofia, unchanged records reused, baseline scans and activity coverage. Requests can page through long periods without a single timeout for the whole report. Unfinished results stay out of the export.
- **Reproducibility.** On a disposable copy, four simulated unchanged Imot.bg scans followed the real local snapshot. All five days returned 652 rental shops, 634 priced, median €14.88/m²/month, and 895 shops for sale, 883 priced, median €2,508.57/m². Browser CSV rows matched the API. Combining all portals left gaps on the four dates lacking other portal scans. The four added dates were test data only.
- **Rollout.** The API and publisher require migration 62. The writer stores references only for unchanged records actually seen. Existing incomplete snapshots remain gaps. An authorized signed-in release check should compare a complete portal day, a sparse day and a filtered CSV against the corresponding scan data.

### Shop search and site comparison

This milestone was verified locally using the 19 December snapshot. The
new workflow starts at **Rentals → Overview or Listings → Find a shop**.

1. Choose a target area, exact size or ±10%, ±20% or ±30%, a maximum
   monthly rent and optionally a neighborhood. This starts a fresh search
   across portals. Standard inventory filters include unplaced ads, area
   ranges overlapping the requested size and starting rents within budget.
   Check the actual area, rent and VAT before shortlisting.
2. Open a rental shop to see comparable fixed monthly EUR asks. The
   default comparison includes shops within ±20% of the ad's area with
   the same VAT label regardless of the budget. It uses the whole district
   inventory and counts each confirmed group once. At ten or more peers
   it shows the median, middle 50%, an equivalent rent for this size and
   the difference from the ad. A sparse district can show a separate
   Sofia-wide reference with at least ten qualifying ads.
3. Use a street clue or review the possible duplicate on the other portal
   to check the address. These hints never supply coordinates or combine
   histories. Verify the entrance with the advertiser or during a visit.
4. Choose **Check nearby businesses** and tap the map or enter coordinates.
   A 500 m check counts operational records and shows up to ten nearest
   names with dates per category. Changing a point clears the report and
   resets the evidence to a possible location. The public listing stays
   unchanged. A missing category and a measured zero are displayed separately.
5. Save a pin with its evidence and asking terms. **Watchlist → Saved shop
   locations** keeps a separate snapshot per source ad and account on this
   browser. Clearing site data removes it. Reopen the ad to check current
   terms. A price change keeps the pin. A changed address link, district,
   area, floor or property type prevents automatic reuse on that ad.
   Select two to five pins to compare on the full map. Pin numbers follow
   selection order. The map URL includes the selected coordinates, with
   no listing IDs, notes, prices or evidence labels.

Chrome found seven 100 m² shops up to €2,000 monthly. One €1,000 ad in
Център had 29 district peers and a median of €17.50/m²/month, equivalent
to €1,750 for 100 m². Another district had two peers and used a separate
€13.55/m²/month reference from 61 Sofia ads. The local sample produced
229 street clues on 652 Imot.bg shop rentals and 12 possible cross-portal
pairs. These are review leads only.

All eight business counts from two example points agreed with the full map.
The points were selected for testing and do not establish the shops' locations.
Browser checks covered English desktop and 375 px Bulgarian mobile layouts,
recovery from a failed nearby request, pin removal and evidence persistence.
The local guest test used an empty basemap. Live tiles, signed-in operation
and field validation remain release checks. The production build, 125
frontend tests, 57 scraper tests and Go tests with disposable PostGIS passed.

## Open MVP work

See the [December archive](completed-2026-12.md) for completed features and test results.

### Overview and activity
- [ ] Record a full manual edit history going forward. There are no earlier revisions to reconstruct.

### Watchlist
- [ ] Support multiple districts and operating requirements per search. Show changes since the last visit across the full result set.
- [ ] Sync preferences per account across devices.

### Analytics
- [x] Add per-portal daily inventory snapshots and asking rates, price histograms, daily coverage gaps, VAT breakdowns, and neighborhood comparisons. The latest inventory groups duplicate ads. Historical counts reflect complete portal observations and cannot reconstruct historical grouping or pin reviews.
- [ ] Add historical grouped lifecycle inventory when grouping history is available. Track missing scheduled scans within a day separately from days with no scans.
- [x] Compare first and latest comparable asks on one ad, report time to the first cut and distinguish reduced listings from price edit counts.
- [ ] Extend price and turnover analysis with size scatter plots, comparable-price screening and time to withdrawal.
- [ ] Verify filtered response times on the production hardware and finish Bulgarian localization.

### Notifications
- [ ] Verify the daily summary across a Sofia day boundary. The first visible refresh on a new day triggers it.
- [ ] Configure background delivery and test retries before enabling any external notification channel.

### Business monitoring
- [ ] Validate recurring business data and closure evidence before displaying openings or closures.

## Release checks
- [ ] Check repeated changes, different VAT bases, unplaced offers, same IDs across portals, withdrawal scan time and no rent/sale mixing.
- [ ] Complete keyboard and signed-in testing, Bulgarian translation and production verification.
- [ ] Time a daily review with a user.
