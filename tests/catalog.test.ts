/**
 * Tests for the bundled archive snapshot and the filters, checked against the raw JSON so they
 * keep passing after the snapshot is refreshed. The handout questions they mirror are noted.
 */

import { enableAssert } from "scenerystack/assert";
import { describe, expect, it } from "vitest";
import { DiscoveryMethod } from "../src/common/model/DiscoveryMethod.js";
import snapshotJson from "../src/common/model/data/pscomppars.json";
import { CATALOG } from "../src/common/model/ExoplanetCatalog.js";
import { ExoplanetDatabase } from "../src/common/model/ExoplanetDatabase.js";
import { FacilityGroup } from "../src/common/model/FacilityGroup.js";
import { FilterPreset } from "../src/common/model/FilterPreset.js";
import { MASS_REFERENCE_COLUMN, PlanetFilter } from "../src/common/model/PlanetFilter.js";
import { keplerCheck } from "../src/common/model/physics.js";
import { Quantity } from "../src/common/model/Quantity.js";
import { sortPlanets } from "../src/common/model/sortPlanets.js";
import { TableColumn } from "../src/common/model/TableColumn.js";
import { describeFilters } from "../src/common/view/FilterSummaryNode.js";
import { ExploreModel } from "../src/explore/model/ExploreModel.js";

const raw = snapshotJson as unknown as {
  planetCount: number;
  categories: { discoverymethod: string[] };
  columns: Record<string, (number | null)[]> & Record<"pl_name", string[]>;
};
const rawNumber = (column: string, i: number): number => raw.columns[column]?.[i] ?? Number.NaN;
const rawMethod = (i: number): string =>
  raw.categories.discoverymethod[raw.columns["discoverymethod"]?.[i] ?? -1] ?? "";
const rawCount = (predicate: (i: number) => boolean): number =>
  raw.columns.pl_name.filter((_, i) => predicate(i)).length;
const between = (x: number, lo: number, hi: number): boolean => x >= lo && x <= hi;

/** The archive lines the filter panel displays: "column: text", then the note, if any. */
const archiveLines = (filter: PlanetFilter): string[] =>
  describeFilters(filter).map(({ column, text, note }) => `${column}: ${text}${note === null ? "" : ` | ${note}`}`);

describe("ExoplanetCatalog", () => {
  it("decodes every planet of the snapshot", () => {
    expect(CATALOG.size).toBe(raw.planetCount);
    expect(CATALOG.size).toBeGreaterThan(6000);
    expect(CATALOG.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("turns empty cells into NaN", () => {
    const masses = CATALOG.column(Quantity.MASS);
    const missing = rawCount((i) => raw.columns["pl_bmasse"]?.[i] === null);
    expect(masses.filter((m) => Number.isNaN(m)).length).toBe(missing);
  });

  it("groups methods so the four main ones plus Other cover every planet (Part 2 table)", () => {
    const counts = DiscoveryMethod.enumeration.values.map(
      (method) => CATALOG.methods.filter((m) => m === method).length,
    );
    expect(counts.reduce((a, b) => a + b, 0)).toBe(CATALOG.size);
    expect(counts[0]).toBe(rawCount((i) => rawMethod(i) === "Transit"));
    expect(counts[1]).toBe(rawCount((i) => rawMethod(i) === "Radial Velocity"));
    // Transit is by far the most productive method.
    expect(counts[0]).toBeGreaterThan(counts[1] ?? 0);
  });

  it("finds the Kepler and TESS discoveries (Q4)", () => {
    const kepler = CATALOG.facilityGroups.filter((g) => g === FacilityGroup.KEPLER).length;
    const tess = CATALOG.facilityGroups.filter((g) => g === FacilityGroup.TESS).length;
    expect(kepler).toBeGreaterThan(2500);
    expect(tess).toBeGreaterThan(900);
  });

  it("retains upper and lower limits and excludes them from measured masses", () => {
    const upper = CATALOG.indexOf("Kepler-62 c");
    expect(CATALOG.value(upper, Quantity.MASS)).toBe(4);
    expect(CATALOG.limit(upper, Quantity.MASS)).toBe(1);
    expect(CATALOG.valuePrefix(upper, Quantity.MASS)).toBe("≤");
    expect(CATALOG.hasMeasuredMass(upper)).toBe(false);
    const lower = raw.columns.pl_name.findIndex((_, i) => rawNumber("pl_bmasselim", i) === -1);
    expect(lower).toBeGreaterThanOrEqual(0);
    expect(CATALOG.valuePrefix(lower, Quantity.MASS)).toBe("≥");
    expect(CATALOG.hasMeasuredMass(lower)).toBe(false);
    const measured = CATALOG.indexOf("TRAPPIST-1 e");
    expect(CATALOG.hasMeasuredMass(measured)).toBe(true);
    expect(CATALOG.valuePrefix(measured, Quantity.MASS)).toBe("");
  });

  it("flags masses estimated from a mass–radius relation", () => {
    const estimated = Array.from({ length: CATALOG.size }, (_, i) => i).filter((i) =>
      CATALOG.isCalculated(i, Quantity.MASS),
    );
    expect(estimated.length).toBeGreaterThan(1000);
    // Orbital periods are never calculated by the archive.
    expect(Array.from({ length: CATALOG.size }, (_, i) => CATALOG.isCalculated(i, Quantity.PERIOD)).some(Boolean)).toBe(
      false,
    );
  });
});

describe("PlanetFilter", () => {
  it("counts planets around Sun-like stars like the archive's filter box (Q7)", () => {
    const filter = new PlanetFilter();
    filter.applyPreset(FilterPreset.SUN_LIKE_STARS);
    expect(filter.matches(CATALOG).length).toBe(rawCount((i) => between(rawNumber("st_mass", i), 0.95, 1.05)));
    expect(archiveLines(filter)).toEqual(["Stellar Mass [Solar mass]: between 0.95 and 1.05"]);
  });

  it("counts recent transit discoveries (Q11)", () => {
    const filter = new PlanetFilter();
    filter.applyPreset(FilterPreset.RECENT);
    for (const method of DiscoveryMethod.enumeration.values) {
      filter.methodVisibleProperty(method).value = method === DiscoveryMethod.TRANSIT;
    }
    expect(filter.matches(CATALOG).length).toBe(
      rawCount((i) => rawNumber("disc_year", i) >= 2024 && rawMethod(i) === "Transit"),
    );
    expect(archiveLines(filter)).toEqual(["Discovery Method: 'Transit'", "Discovery Year: >=2024"]);
  });

  it("lists Earth-like orbits around Sun-like stars (Q21)", () => {
    const filter = new PlanetFilter();
    filter.applyPreset(FilterPreset.EARTH_LIKE_ORBITS);
    const expected = rawCount(
      (i) => between(rawNumber("pl_orbsmax", i), 0.72, 1.5) && between(rawNumber("st_mass", i), 0.9, 1.1),
    );
    expect(filter.matches(CATALOG).length).toBe(expected);
    expect(expected).toBeGreaterThan(20);
    expect(expected).toBeLessThan(CATALOG.size / 20);
  });

  it("hides empty cells with 'not null' (Part 3)", () => {
    const filter = new PlanetFilter();
    filter.applyPreset(FilterPreset.ORBIT_KNOWN);
    const n = filter.matches(CATALOG).length;
    expect(n).toBe(
      rawCount((i) => ["pl_orbsmax", "pl_orbper", "st_mass"].every((c) => Number.isFinite(rawNumber(c, i)))),
    );
    expect(archiveLines(filter).every((line) => line.endsWith(": not null"))).toBe(true);
    expect(archiveLines(filter).length).toBe(3);
  });

  it("keeps measured masses only, excluding calculated values and limits (Q24)", () => {
    const filter = new PlanetFilter();
    filter.measuredMassOnlyProperty.value = true;
    const matches = filter.matches(CATALOG);
    expect(matches.every((i) => !CATALOG.isCalculated(i, Quantity.MASS))).toBe(true);
    expect(archiveLines(filter)).toEqual([
      `${MASS_REFERENCE_COLUMN}: !=calculated | Also keeps upper and lower limits, which the sim leaves out.`,
    ]);
    expect(matches.every((i) => !CATALOG.isLimit(i, Quantity.MASS))).toBe(true);
  });

  it("writes one-sided bounds as >= and <=, and swaps reversed bounds", () => {
    const filter = new PlanetFilter();
    const criterion = filter.criterion(Quantity.PERIOD);
    criterion.setRange(null, 10);
    expect(criterion.archiveSyntax).toBe("<=10");
    criterion.setRange(30, 3);
    expect(criterion.archiveSyntax).toBe("between 3 and 30");
    expect(criterion.accepts(10)).toBe(true);
    expect(criterion.accepts(2)).toBe(false);
    expect(criterion.accepts(31)).toBe(false);
    // The keypad edits properties directly, without going through setRange.
    criterion.minProperty.value = 50;
    expect(criterion.accepts(40)).toBe(true);
    expect(criterion.accepts(60)).toBe(false);
  });

  it("says when no single archive entry matches the method checkboxes", () => {
    const filter = new PlanetFilter();
    const show = (...methods: DiscoveryMethod[]): string[] => {
      for (const method of DiscoveryMethod.enumeration.values) {
        filter.methodVisibleProperty(method).value = methods.includes(method);
      }
      return archiveLines(filter);
    };
    const { RADIAL_VELOCITY, MICROLENSING, IMAGING, OTHER } = DiscoveryMethod;
    // Transit unchecked, the rest (with Other) checked.
    expect(show(RADIAL_VELOCITY, MICROLENSING, IMAGING, OTHER)).toEqual([
      "Discovery Method: 'Radial Velocity', 'Microlensing', 'Imaging' | Filter one method at a time; Other can't be typed.",
    ]);
    expect(show(RADIAL_VELOCITY, IMAGING)).toEqual([
      "Discovery Method: 'Radial Velocity', 'Imaging' | Filter one method at a time.",
    ]);
    expect(show(OTHER)).toEqual(["Discovery Method:  | Other can't be typed as one filter."]);
    expect(show()).toEqual(["Discovery Method:  | No method is selected, so there is nothing to type."]);
    expect(show(...DiscoveryMethod.enumeration.values)).toEqual([]);
  });

  it("keeps the range typed when both bounds move past the old ones, with assertions on", () => {
    enableAssert();
    const filter = new PlanetFilter();
    const year = filter.criterion(Quantity.DISCOVERY_YEAR);
    // The keypad sets one bound at a time.
    year.minProperty.value = 2010;
    year.maxProperty.value = 2015;
    year.minProperty.value = 2020;
    expect([year.minProperty.value, year.maxProperty.value, year.isReversed]).toEqual([2020, 2015, true]);
    expect(year.archiveSyntax).toBe("between 2015 and 2020");
    year.maxProperty.value = 2025;
    expect([year.lower, year.upper, year.isReversed]).toEqual([2020, 2025, false]);
    expect(filter.matches(CATALOG).length).toBe(rawCount((i) => between(rawNumber("disc_year", i), 2020, 2025)));
    // Moving down past the old range, maximum first.
    year.maxProperty.value = 2005;
    year.minProperty.value = 2000;
    expect(year.archiveSyntax).toBe("between 2000 and 2005");
  });

  it("shows a typed bound with every digit in the summary and the archive text", () => {
    const filter = new PlanetFilter();
    filter.criterion(Quantity.MASS).minProperty.value = 1234.5;
    expect(describeFilters(filter)[0]?.readable).toBe("Planet mass: at least 1234.5 M⊕");
    expect(archiveLines(filter)).toEqual(["Planet Mass or Mass*sin(i) [Earth Mass]: >=1234.5"]);
    filter.criterion(Quantity.MASS).minProperty.value = 1234567.5;
    expect(archiveLines(filter)).toEqual(["Planet Mass or Mass*sin(i) [Earth Mass]: >=1234567.5"]);
  });

  it("notifies once per preset, range or reset", () => {
    const filter = new PlanetFilter();
    let changes = 0;
    filter.changedEmitter.addListener(() => changes++);
    const changesDuring = (action: () => void): number => {
      changes = 0;
      action();
      return changes;
    };
    expect(changesDuring(() => filter.applyPreset(FilterPreset.EARTH_LIKE_ORBITS))).toBe(1);
    expect(changesDuring(() => filter.applyPreset(FilterPreset.SUN_LIKE_STARS))).toBe(1);
    expect(changesDuring(() => filter.criterion(Quantity.STAR_MASS).setRange(1, 2))).toBe(1);
    filter.methodVisibleProperty(DiscoveryMethod.OTHER).value = false;
    filter.measuredMassOnlyProperty.value = true;
    expect(changesDuring(() => filter.reset())).toBe(1);
    expect(changesDuring(() => filter.reset())).toBe(0);
    filter.criterion(Quantity.MASS).setRange(1, 2);
    expect(changesDuring(() => filter.criterion(Quantity.MASS).reset())).toBe(1);
  });

  it("notifies on every change and resets to no filter", () => {
    const filter = new PlanetFilter();
    let changes = 0;
    filter.changedEmitter.addListener(() => changes++);
    filter.criterion(Quantity.RADIUS).maxProperty.value = 2;
    filter.methodVisibleProperty(DiscoveryMethod.IMAGING).value = false;
    expect(changes).toBe(2);
    expect(filter.isActive).toBe(true);
    filter.reset();
    expect(filter.isActive).toBe(false);
    expect(filter.matches(CATALOG).length).toBe(CATALOG.size);
  });
});

describe("sortPlanets", () => {
  const all = Uint32Array.from({ length: CATALOG.size }, (_, i) => i);

  it("puts planets with no value last in both directions", () => {
    for (const ascending of [true, false]) {
      const sorted = sortPlanets(CATALOG, all, TableColumn.MASS, ascending);
      const masses = Array.from(sorted, (i) => CATALOG.value(i, Quantity.MASS));
      const firstMissing = masses.findIndex((m) => Number.isNaN(m));
      expect(masses.slice(firstMissing).every((m) => Number.isNaN(m))).toBe(true);
      const known = masses.slice(0, firstMissing);
      expect(known.every((m, k) => k === 0 || (ascending ? m >= (known[k - 1] ?? 0) : m <= (known[k - 1] ?? 0)))).toBe(
        true,
      );
    }
  });

  it("sorts names naturally", () => {
    const sorted = Array.from(sortPlanets(CATALOG, all, TableColumn.NAME, true), (i) => CATALOG.names[i]);
    expect(sorted.indexOf("Kepler-2 b")).toBeLessThan(sorted.indexOf("Kepler-10 b"));
  });

  it("finds the extremes of Part 3 and they obey Kepler's third law (Q13–Q19)", () => {
    const filter = new PlanetFilter();
    filter.applyPreset(FilterPreset.ORBIT_KNOWN);
    const known = filter.matches(CATALOG);
    const shortest = sortPlanets(CATALOG, known, TableColumn.PERIOD, true)[0] as number;
    const check = keplerCheck(
      CATALOG.value(shortest, Quantity.PERIOD),
      CATALOG.value(shortest, Quantity.SEMI_MAJOR_AXIS),
      CATALOG.value(shortest, Quantity.STAR_MASS),
    );
    expect(Math.abs(check.fractionalDifference)).toBeLessThan(0.1);
    const widest = sortPlanets(CATALOG, known, TableColumn.SEMI_MAJOR_AXIS, false)[0] as number;
    expect(CATALOG.methods[widest]).toBe(DiscoveryMethod.IMAGING);
  });
});

describe("ExoplanetDatabase", () => {
  it("keeps the sorted list in step with the filter and sort column", () => {
    const database = new ExoplanetDatabase();
    database.filter.applyPreset(FilterPreset.EARTH_LIKE_ORBITS);
    database.filter.measuredMassOnlyProperty.value = true;
    database.sortBy(TableColumn.MASS);
    const sorted = database.sortedPlanetsProperty.value;
    expect(sorted.length).toBe(database.matchingPlanetsProperty.value.length);
    const masses = Array.from(sorted, (i) => CATALOG.value(i, Quantity.MASS));
    expect(masses[0]).toBeLessThanOrEqual(masses[1] ?? Number.POSITIVE_INFINITY);
    database.sortBy(TableColumn.MASS);
    expect(database.sortAscendingProperty.value).toBe(false);
    database.reset();
    expect(database.sortedPlanetsProperty.value.length).toBe(CATALOG.size);
  });
});

describe("ExploreModel scrolling", () => {
  it("returns to the top of a new order when no listed planet is selected", () => {
    const database = new ExoplanetDatabase();
    const model = new ExploreModel(database);
    model.scrollBy(3000);
    database.sortBy(TableColumn.RADIUS);
    expect(model.firstRowProperty.value).toBe(0);
    model.scrollBy(3000);
    database.sortBy(TableColumn.RADIUS);
    expect(model.firstRowProperty.value).toBe(0);
    // A selected planet that the filters exclude has no row to keep in view.
    database.selectedPlanetProperty.value = CATALOG.indexOf("51 Peg b");
    database.filter.applyPreset(FilterPreset.RECENT);
    expect(database.selectionListedProperty.value).toBe(false);
    model.scrollBy(500);
    database.sortBy(TableColumn.MASS);
    expect(model.firstRowProperty.value).toBe(0);
  });

  it("scrolls back to the selected planet for Show in Table", () => {
    const database = new ExoplanetDatabase();
    const model = new ExploreModel(database);
    const selected = database.sortedPlanetsProperty.value[5000] as number;
    database.selectedPlanetProperty.value = selected;
    expect(database.selectionListedProperty.value).toBe(true);
    model.scrollBy(1984);
    expect(model.visiblePlanetIndicesProperty.value).not.toContain(selected);
    model.scrollToSelection();
    expect(model.visiblePlanetIndicesProperty.value).toContain(selected);
  });
});

describe("CountsModel", () => {
  it("splits the planets discovered since a year by method", async () => {
    const { CountsModel } = await import("../src/counts/model/CountsModel.js");
    const model = new CountsModel();
    const all = model.methodCounts(model.yearRange.min);
    expect(all.reduce((a, b) => a + b, 0)).toBe(CATALOG.size);
    const recent = model.methodCounts(2024);
    expect(recent.reduce((a, b) => a + b, 0)).toBe(rawCount((i) => rawNumber("disc_year", i) >= 2024));
  });
});
