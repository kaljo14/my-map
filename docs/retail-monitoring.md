# Sofia retail monitoring

Goal — review new offers, reductions, returns, withdrawals, watched matches and portal health in under a minute. Keep the existing map accessible, with commercial rentals as the default. Keep apartment sale totals separate from monthly rents.

## Open MVP work

Start with price history and neighborhood analytics. See the [December archive](completed-2026-12.md) for completed features and test results.

### Overview and activity
- [ ] Record a full manual edit history going forward. There are no earlier revisions to reconstruct.

### Watchlist
- [ ] Sync preferences per account across devices.

### Analytics
- [ ] Add a full historical active inventory series, price histograms, explicit missing-slot markers and VAT segmentation. Scan totals count observed rows and can differ from lifecycle inventory.

### Notifications
- [ ] Verify the daily summary across a Sofia day boundary. The first visible refresh on a new day triggers it.
- [ ] Configure background delivery and test retries before enabling any external notification channel.

### Business monitoring
- [ ] Validate recurring business data and closure evidence before displaying openings or closures.

## Release checks
- [ ] Check repeated changes, different VAT bases, unplaced offers, same IDs across portals, withdrawal scan time and no rent/sale mixing.
- [ ] Complete keyboard and signed-in testing, Bulgarian translation and production verification.
- [ ] Time a daily review with a user.
