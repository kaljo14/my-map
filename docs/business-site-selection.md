# Choose a business site in Sofia

The public [How it works guide](/#site-selection) and [All Features page](/features#site-selection) explain the calculations with a café example in English and Bulgarian. Change what is left per sale and the number of extra sales to test the monthly difference. The example uses the same calculation as the rent test. Changes stay on the page. Each comparison panel opens its own explanation in a new tab so the operator can keep the comparison in view.

Open **Business → Saved sites**. Choose **Try a sample comparison** to explore the workflow with fictional leases, visits and counts on real map data. Leaving the sample discards changes. It never writes to the site store.

## From a listing to an offer

1. In **Find a shop**, enter the advertised rent and area filters. Under **Site requirements for new saves**, choose a business type, a key hour in Sofia and a monthly ceiling for rent plus mandatory fees. These optional values follow a new site saved from the results. They stay out of listing searches, URLs and linked existing sites.
2. Save a lead even when the ad only names a district. In **Review site**, enter usable floor area and review the advertised areas of linked offers. Under **Format fit**, add the suggested requirements for the business and deselect any that are preferences. Enter monthly rent, fees and VAT status under **Costs**. Use zero only when a charge is known to be zero.
3. Select up to five records in the desired order. Choose **Analyse sites**. The first selection is the initial reference. Changing the reference keeps the common assumptions for a fair comparison. **Reset to saved** loads the chosen reference's assumptions. **Save assumptions to reference** updates only that record. Changing the business type clears values whose meaning depends on the unit of sale.
4. **Overview** compares known costs, usable and advertised areas, cost per usable square metre, hard requirements and open questions. An unmet hard requirement can rule a site out. Missing evidence leads to a call. Dated conflicts prompt an access check. A cost or capacity shortfall prompts negotiation. These suggestions never change a site's stage. Copy questions for a broker, then use **Review site** to record findings and a decision.
5. For each finalist, confirm the exact entrance with a source, date and reviewer. Compare [trading hours](trading-hours.md), then collect [visits, routes and access notices](field-checks.md). Times use Sofia local time. Nearby schedules, footway links and possible entrances require field verification. Access alerts use only manually entered notices.
6. Mark existing branches in the editor. Open [Expansion](expansion.md) to compare additional covered residents and find streets with similar surroundings. A target street opens a draft with a possible pin, business type and key hour. It has no assumed lease or linked offer. Check nearby mapped ads and district-only leads separately.
7. **500 m report** keeps the original property and district comparison. A single spatial request includes only available coordinates. Unplaced sites keep their columns and show a dash for missing spatial data. The public CSV uses the original column numbers of pinned sites. Nearby names and distances could reveal a location. The map link contains coordinates and is offered when all selected sites have pins.

## Rent test

All figures are scenarios using operator inputs. Use consistent VAT terms. A difference needs two known, matching VAT treatments. Sale prices, dollar asks and starting prices never populate monthly rent.

| Result | Calculation |
| --- | --- |
| Monthly occupancy | Rent plus mandatory fees. Missing fees need both estimated limits to show a range. |
| Monthly difference | Candidate occupancy minus reference occupancy, plus the difference in other monthly estimates if enabled. Shared costs cancel out. |
| Extra sales or bookings per day | Positive monthly difference divided by contribution per transaction and monthly trading days. |
| Active members | Positive monthly difference divided by monthly contribution per member. |
| Offer that ties the reference | Reference occupancy plus extra monthly contribution, adjusted for site-specific costs. The calculation caps expected extra volume at the stated spare capacity. |
| Operating break-even | Occupancy plus shared fixed costs and any included site costs, divided by contribution and the applicable trading period. |
| Maximum occupancy at target volume | Total monthly contribution at that volume less shared fixed costs and any included site costs. Check the separate budget too. |

Contribution is the amount remaining after variable costs. Include salaries and other recurring obligations once. Keep upfront costs separate. The low and high difference use opposite ends of the cost ranges. Sensitivity varies contribution by 20% each way. Offices and warehouses retain the occupancy comparison without a sales calculation. Scheduled businesses, nearby residents and observed passersby are never converted into revenue.

In the sample, €2,100 less €1,450 gives €650 a month. At €5 per sale and 26 trading days, the higher rent requires five additional sales per day. Three extra sales support €390 a month. The matching offer is €1,840 all-in, €260 below the asking cost.

## Storage and verification

The optional `plan`, `usableArea`, `branch` and `field` properties extend the private schema 1 site document. Both clients and the site API validate the inputs. Existing records remain readable. The API uses the existing owner and revision checks, 64 KiB document limit and 200-site account limit. No new database migration is needed. The local guest preview uses its own browser storage. Trading role overrides, comparison selections and unsaved calculations are temporary.

The static data and reproduction steps are documented with each feature. The opening hours parser loads on demand. The network loads for a route preview. Run `npm test`, `npm run lint` and `npm run build` in the frontend. In GeoPulse, set `RENTAL_TEST_DATABASE_URL` to a disposable PostGIS database and run `go test ./...` and `go vet ./...`. The private site tests cover legacy records, field validation, write conflicts, owner isolation and a JSONB round trip.
