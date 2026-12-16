# Building selection for apartments and retail

Plan and progress · 16 December 2026

## Current scope · OpenStreetMap only

- [x] Use the existing OpenFreeMap building tiles. No live or local cadastral requests, proxy routes, unit filters or provider status messages are active.
- [x] Match the other analysis panels with PanelHeader, StatItem, dark surfaces and terracotta accents. Regular buildings have a muted tint. Hover and selection highlight one footprint at a time.
- [x] Keep property and 1 km views, nearby places from visible layers and the signed-in retail listing action. A pin starts as approximate. It cannot identify a unit.
- [x] All 20 tests and the production build passed. The map bundle contains no cadastral endpoints. The suite includes isolated tests of the paused tools.
- [ ] Visually verify both themes and phone layout when browser access is available.

## Property details

- [x] Look up mapped addresses, entrances, shops, unit outlines and levels using OpenStreetMap via Overpass. Photon reverse geocoding supplies a labelled nearby hint. These requests send the selected bounds or coordinates to those providers. Manual labels stay in the picker.
- [x] Highlight an unambiguous unit outline, or mark a mapped point and indicate the nearest wall within three metres. A wall direction does not establish a unit’s exposure. Where floors overlap, choose the unit from the dropdown.
- [x] Support manual labels and side markings until the picker closes. Retail drafts can use the selected point and mapped address.
- [ ] Verify real Sofia data and browser interactions. DNS resolution for both providers was unavailable during development. Test fixtures cover direction, stacked units, adjacent buildings, cleanup and approximate address handling.

## Manual check

Open **Choose on map**, search an address or zoom to level 16+, and select two adjacent buildings in turn. Only the last footprint should have a terracotta outline. Click empty space to clear it or press Escape to close. Hover and selection use polygon containment, including courtyard holes, to isolate one part of a grouped feature. OSM footprints may still be clipped at tile boundaries.

## Paused work

The [import guide](cadastre-import.md), local/liveCadastre.ts and local/cadastreProxy.ts remain outside the running app. Live provider responses, individual unit coverage and GDAL conversion have not been verified. Revisit only if cadastral support is requested again.

## Reference and scope

[Mesto](https://mesto.bg/en) credits AGCC via INSPIRE. Users navigate by address or zoom, select a highlighted footprint, then narrow units by entrance, floor, number or area. Its [sample report](https://mesto.bg/en/primeren-otchet) switches between the property and a 1 km area with nearby places and layers. The supplied review page was inaccessible and interactive browser access failed. This describes observable behavior, not Mesto's private implementation.
