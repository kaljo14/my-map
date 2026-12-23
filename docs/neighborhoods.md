# Sofia neighborhood selection and buying research

1. Unify reviewed city names before filtering, grouping and calculating prices. Keep raw observations intact, use Bulgarian display names and accept Latin aliases. Preserve numbered areas, villages, villa zones and separate Sofia Oblast settlements. Normalize house labels on cards, in filters and in saved searches.
2. Offer a searchable citywide list independent of the current page or viewport. Let buyers select a SofiaPlan boundary on the map, highlight it and use the same filter for pins, unplaced offers, changes and archives. Keep name selection available without tiles.
3. Show the selected neighborhood's current asking-price distribution alongside Sofia for the same residential category and VAT terms. Include sample size, source coverage and date. Suppress sparse estimates. Avoid forecasts or a buy rating based on listings alone.
4. Verify aliases, distinct subdivisions, sparse samples, property grouping and market separation using frontend and disposable PostGIS tests. Check map selection, reset and switching markets. Release API before UI.

## Local verification on 23 December 2026

The Vue production build and 67 frontend tests passed. Go tests ran against a disposable PostGIS database. Chrome used simulated offers and a synthetic vector tile to check Latin search, Bulgarian labels, map selection, numbered subdivisions, the house filter, the price comparison, the metro toggle and reset. The default ESLint configuration lacks a TypeScript parser. A temporary TypeScript-aware configuration checked the changed source files.

The map also offers existing SofiaPlan overlays for metro access, zoning, development potential and high-probability flooding. The price panel uses the entire city inventory across portals and sizes for the selected category and VAT terms. It ignores viewport, budget and portal filters. Houses includes villas and individual house floors. Check live tile coverage, actual portal spellings and query latency after release.
