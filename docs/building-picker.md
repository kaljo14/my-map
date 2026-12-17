# Building selection for apartments and retail

## Cadastral selection

**Choose on map** is available when the cadastre feature is enabled. The picker hides basemap building footprints while open and restores them on close. Roads and labels remain available for navigation. Only buildings from the active GeoPulse delivery and their recorded units are selectable. Missing coverage, failed requests and stale dataset versions never trigger a second property provider.

## Manual check

Zoom to level 16 or higher. Choose two adjacent teal buildings in turn and check that only the latest building has a selection outline. Select a floor, click a unit and confirm the recorded area. Switch to the 1 km view to hide the floor. Click empty space to clear the selection. Close with Escape to restore the normal basemap.

## Sofia cadastre

The picker can read imported cadastral buildings and units from GeoPulse when the pilot is enabled. See the [import and review commands](cadastre-import.md) and the [cadastre plan](cadastre-property-plan.md). The live provider experiments remain outside the picker. Local Compose loads the active PostGIS snapshot with selectable floor polygons.

## Reference and scope

[Mesto](https://mesto.bg/en) credits AGCC via INSPIRE. Users navigate by address or zoom, select a highlighted footprint, then narrow units by entrance, floor, number or area. Its [sample report](https://mesto.bg/en/primeren-otchet) switches between the property and a 1 km area with nearby places and layers. The supplied review page was inaccessible and interactive browser access failed. This describes observable behavior, not Mesto's private implementation.
