# Sofia metro in Lonctus

Open **Layers → Infrastructure**. Metro Lines and Metro Stops use the dated Sofia Traffic service. Metro plans is optional. Its default period shows construction projects with a city completion target through 2028.

```text
/map?panel=layers&layers=MetroVector,MetroStops,MetroPlans&metroPeriod=all&market=off&lat=42.686&lng=23.292&zoom=11.45
```

Links preserve the period, bilingual search (`metroQuery`) and separate line selections (`metroLines`, `metroStops`). Values such as `M1,M4` and `none` are supported. Existing links without `MetroPlans` leave the projects hidden.

| Period | Included route stops on 24 December 2026 |
| --- | --- |
| By 2027 | 1 at the Obelya rail interchange, targeted for summer 2027 |
| By 2028 | 7 including the six Slatina stations, targeted for early 2028 |
| Undated | 12 across Lyulin, Studentski Grad, Malinova Dolina and Business Park |
| All | 19 route stops at 18 locations. The two Simeonovo records share a pin. |

Solid lines show service. Dashes show construction and dots show earlier proposals. Open a hollow marker to see competing dates, source links and review date. The Lyulin estimate assumes a spring 2027 start and 36 months of work. The older 2035 planning horizon has no opening date. Search M3 or M6 to find the same Slatina project.

Listing and comparison cards calculate straight-line estimates to the nearest operating stop and nearest proposed site across all six projects. Changing a filter leaves those calculations independent of the visible selection. The proposed sites never enter routing, catchment polygons, foot traffic or opportunity scoring. See [location evidence and historical access bands](metro-geodata.md) for geometry quality and source attribution.

## Running alongside the API worktree

For an existing local setup, point Compose to the matching GeoPulse checkout and your existing database dump. The launch command uses the usual local stack and ports. Use a separate test environment when another stack is running.

```sh
export GEOPULSE_ROOT="$(cd ../neofyis-geopulse && pwd)"
export GEOPULSE_SNAPSHOT=/absolute/path/to/geopulse.dump
npm ci
npm test
npm run build
npm run dev:stack
```

The API needs migration 63. Local Compose sets `METRO_REFRESH=1` by default. Set it to 0 for offline work. An undated legacy service uses the four previous Martin sources. A published revision uses one versioned tile URL. Readers in the same tab share the stop response and retain the last good revision on failure.

## Reviewing changes

Review municipal and operator notices monthly and at each milestone. Edit [projects.ts](../src/data/metro/projects.ts) and [locations.ts](../src/data/metro/locations.ts) together. Preserve stable IDs and past forecasts. Mark superseded milestones, select one current city completion target with `headline: true`, keep its published precision and update the review date. Omit the headline for tender dates, estimates and strategic horizons. Keep unsupported sites out of the geometry.

Before moving a station to operating service, verify the operator’s opening notice and actual scheduled trips. Coordinate the corresponding service revision with GeoPulse, remove or shorten the planned corridor, and check for duplicate markers, branch continuity and shared hubs. Repeat the period counts, shared-link round trip and mobile popup checks in English and Bulgarian on both map themes.
