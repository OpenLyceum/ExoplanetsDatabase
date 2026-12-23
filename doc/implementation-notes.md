# Exoplanets Database — Implementation Notes

Structure, invariants and the reasons behind them. The data, formulas and their limits are in
[model.md](model.md).

## Architecture

```
src/main.ts
  ├─ ExoplanetsDatabasePreferencesModel (passed explicitly to Explore and Plot Builder)
  ├─ ExoplanetDatabase (shared: filter, sort, selection)
  ├─ src/counts/    CountsScreen       CountsModel (catalog, since-year)          → CountsScreenView
  ├─ src/explore/   ExploreScreen      ExploreModel (database, visible columns)   → ExploreScreenView
  ├─ src/gallery/   PlotGalleryScreen  PlotGalleryModel (preset, Solar System)    → PlotGalleryScreenView
  └─ src/builder/   PlotBuilderScreen  PlotBuilderModel (database, axes, colouring, showInTable) → PlotBuilderScreenView

src/common/model/  ExoplanetCatalog (CATALOG), Quantity, DiscoveryMethod, FacilityGroup, TableColumn,
                   RangeCriterion, PlanetFilter, FilterPreset, sortPlanets, ExoplanetDatabase,
                   physics, ironRadius, SolarSystem, plotPoints, data/{pscomppars,pureIron}.json
src/common/view/   PlotFrameNode, PointCloudNode, ScatterChartNode, StackedBarChartNode, LegendNode,
                   pointColorings, guides, MarkerShape, dataStyles, format, FilterDialog,
                   FilterSummaryNode, MethodCheckboxGroup, MatchCountNode, DataCreditNode
src/preferences/   ExoplanetsDatabasePreferencesModel, ExoplanetsDatabasePreferencesNode,
                   exoplanetsDatabaseQueryParameters
```

Nothing evolves in time; every model's `step` is empty.

## Key design decisions

- **Bundled snapshot, not live queries.** The archive's TAP endpoint returns no
  `Access-Control-Allow-Origin` header (checked 2026-11-05; the preflight returns 502), so a page on
  GitHub Pages cannot read it, and a public CORS proxy would be unreliable in class. The user chose
  a frozen snapshot refreshed by hand. The template CSP stays `connect-src 'self' blob:`.
- **Column-oriented, type-checked JSON** with categories as indices: one array per column keeps the
  file small and fast to decode into `Float64Array`s (NaN for empty cells). `ExoplanetCatalog.ts`
  imports `src/common/model/data/pscomppars.json` directly against the `ArchiveSnapshot` type so
  schema drift fails type-checking. The fetch script writes one column per line so diffs stay
  readable; the data folder is excluded from Biome.
- **Explicit preferences plumbing.** `main.ts` constructs one `ExoplanetsDatabasePreferencesModel`
  (`showArchiveSyntaxProperty`, initialized from `?archiveSyntax`) and passes it explicitly into
  `ExploreScreen` and `PlotBuilderScreen` (and on to `PlanetTableNode`, `FilterSummaryNode`, and
  `showFilterDialog`, which caches dialogs in a `WeakMap` keyed by preferences model).
- **Derived state over imperative sync.** `ExoplanetDatabase` exposes `matchingPlanetsProperty`
  read-only and derives `sortedPlanetsProperty` from matching planets and sort state. `ExploreModel`
  derives `visibleColumnsProperty`, `maxFirstRowProperty`, and `visiblePlanetIndicesProperty`.
  `FilterDialog` derives its archive-syntax RichText via `DerivedProperty` over the criterion bounds,
  `requireValueProperty`, and localized pattern strings. Plot and filter labels (`ColorBy`,
  `FilterPreset`, `GalleryPreset`, `SolarSystem`) use typed string keys.
- **One notification per action.** `RangeCriterion` and `PlanetFilter` batch presets, ranges and resets,
  so `changedEmitter` fires once and no half-applied filter is counted or announced.
- **Language changes** redraw through `localeProperty`, never through one string standing in for the
  language: some strings are the same in two languages.
- **Virtualised table.** `PlanetTableNode` builds `rowCount` rows once and rewrites their text on
  scroll, sort and filter. Column nodes are cached per `TableColumn` and repositioned when the
  visible columns change, so nothing is created or disposed while browsing. The scroll bar is a
  `VSlider` on a 0–1 fraction (its range never changes as the match count does).
- **Disposing rebuilt subtrees.** Nodes that rebuild nested `Text`/`RichText` trees on selection,
  filter, replot, or locale changes (`PlanetCardNode`, `LegendNode`, `FilterSummaryNode`,
  `ScatterChartNode`, `StackedBarChartNode`, and `guides`) tear down replaced subtrees with
  `disposeSubtree()` so detached labels unlink from localized string and color Properties.
- **Canvas point cloud.** About 6,500 markers are painted per frame in one path per group;
  picking scans the view positions cached during the last paint.
- **Shared filters.** Explore and Plot Builder share one `ExoplanetDatabase` so a filtered table
  and its plot always agree; the Plot Builder's axis ranges come from all planets so the axes do not
  jump while filtering.
- **Gallery mass plots show measured masses only**, and radius plots measured radii only: plotting
  the archive's estimates would draw the archive's own mass–radius formula as a fake trend.
- **Mass vs orbit size is the default plot.** Microlensing and imaging planets rarely have periods
  (12 of 292 microlensing planets), so mass vs period would hide them.
- **Labels avoid each other.** Solar System labels try right, left, below and above their marker;
  guide labels sit on a translucent backdrop above the points; Kepler-line labels follow their lines.
- **Counts screen accessibility.** `CountsKeyboardHelpContent` pairs `BasicActionsKeyboardHelpSection`
  with `SpinnerControlsKeyboardHelpSection` (matching the starting-year `NumberSpinner`), and
  `CountsScreenSummaryContent` derives live discovery counts from `methodCountsProperty` and
  `sinceYearProperty`.

## Refreshing the data

```bash
npm run fetch-data   # prints a summary to compare with the archive's Exoplanet Counts page
npm test
```

Then commit `src/common/model/data/pscomppars.json`. If the archive renames a column, the script
fails loudly; `Quantity.archiveTitle` holds the interactive table's column titles used in the
archive-syntax panel.

## Accessibility

- Custom keyboard paths: the table body (arrows, Page Up/Down, Home/End move the selection),
  scatter plots (left/right step through planets in x order) and bar charts (left/right step
  through bars); each speaks the planet or bar it lands on. The table speaks the visible columns' values.
- The planet card, the method counts and the gallery caption are accessible paragraphs. Sort headers
  and bound buttons carry their state in their names, and the scroll bar reads as a row range.
- Explore and Plot Builder screen summaries are live (match count, selection, plotted
  quantities); the match count is also announced when the filters change.
- Each discovery method has its own marker shape (`MarkerShape`), so colour is never the only cue.

## Testing

- `tests/catalog.test.ts` recomputes the activity's answers from the raw JSON (method counts, Sun-like
  stars, recent transits, Earth-like orbits, `not null`, measured masses, extremes and Kepler's law),
  so the tests keep passing after a refresh.
- `tests/physics.test.ts`, `tests/ironRadius.test.ts`, `tests/plotPoints.test.ts`, and
  `tests/counts-summary.test.ts` cover formulas, iron-radius interpolation, chart points, and live
  Counts screen-summary descriptions.
- `tests/screen-views.test.ts` covers language switches and screen-reader content.
- `tests/memory-leak.test.ts` checks disposable view nodes and rebuilt planet-card, legend, and
  filter-summary subtrees against a long-lived shared database.
- `npm run test:fuzz` runs the Playwright pointer and keyboard fuzz.
