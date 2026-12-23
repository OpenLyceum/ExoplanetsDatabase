/**
 * Tests of what the screens say: the text on them after a language switch, and what a screen reader
 * finds on them.
 */

import { localeProperty } from "scenerystack/joist";
import { type Node, RichText, Text } from "scenerystack/scenery";
import { Tandem } from "scenerystack/tandem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlotBuilderModel } from "../src/builder/model/PlotBuilderModel.js";
import { PlotBuilderScreenSummaryContent } from "../src/builder/view/PlotBuilderScreenSummaryContent.js";
import { PlotBuilderScreenView } from "../src/builder/view/PlotBuilderScreenView.js";
import { DiscoveryMethod } from "../src/common/model/DiscoveryMethod.js";
import { CATALOG } from "../src/common/model/ExoplanetCatalog.js";
import { ExoplanetDatabase } from "../src/common/model/ExoplanetDatabase.js";
import { Quantity } from "../src/common/model/Quantity.js";
import { TableColumn } from "../src/common/model/TableColumn.js";
import { BoundField } from "../src/common/view/FilterDialog.js";
import { CountsModel } from "../src/counts/model/CountsModel.js";
import { CountsScreenView } from "../src/counts/view/CountsScreenView.js";
import { ExploreModel } from "../src/explore/model/ExploreModel.js";
import { PlanetCardNode } from "../src/explore/view/PlanetCardNode.js";
import { PlanetTableNode } from "../src/explore/view/PlanetTableNode.js";
import { GalleryPreset } from "../src/gallery/model/GalleryPreset.js";
import { PlotGalleryModel } from "../src/gallery/model/PlotGalleryModel.js";
import { PlotGalleryScreenView } from "../src/gallery/view/PlotGalleryScreenView.js";
import { StringManager } from "../src/i18n/StringManager.js";
import { ExoplanetsDatabasePreferencesModel } from "../src/preferences/ExoplanetsDatabasePreferencesModel.js";

const preferences = new ExoplanetsDatabasePreferencesModel();

const descendants = (root: Node): Node[] => [root, ...root.children.flatMap(descendants)];
const texts = (root: Node): string[] =>
  descendants(root).flatMap((node) => (node instanceof Text || node instanceof RichText ? [node.string] : []));
const paragraphs = (root: Node): string[] =>
  descendants(root).flatMap((node) => (node.accessibleParagraph ? [node.accessibleParagraph] : []));
const names = (root: Node): string[] =>
  descendants(root).flatMap((node) => (node.accessibleName ? [node.accessibleName] : []));

beforeEach(() => {
  // The shared harness initializes English only; allow these tests to exercise the bundled translations.
  vi.spyOn(window.phet["chipper"], "checkAndRemapLocale").mockImplementation((locale) => locale);
});
afterEach(() => {
  localeProperty.value = "en";
});

describe("switching the language", () => {
  it("rewrites the table's method cells", () => {
    const database = new ExoplanetDatabase();
    database.filter.methodVisibleProperty(DiscoveryMethod.TRANSIT).value = false;
    const table = new PlanetTableNode(new ExploreModel(database), preferences, 566);
    expect(texts(table)).toContain("RV");
    localeProperty.value = "fr";
    expect(texts(table)).toContain("VR");
    expect(texts(table)).not.toContain("RV");
    expect(texts(table)).not.toContain("Microlens.");
    localeProperty.value = "es";
    expect(texts(table)).not.toContain("Microlent.");
  });

  it("rewrites the Plot Builder's filter buttons and Solar System labels", () => {
    const view = new PlotBuilderScreenView(
      new PlotBuilderModel(new ExoplanetDatabase(), () => undefined),
      preferences,
      {
        tandem: Tandem.OPT_OUT,
      },
    );
    expect(texts(view)).toEqual(expect.arrayContaining(["Filter Semi-major axis…", "Mercury", "Saturn"]));
    localeProperty.value = "fr";
    expect(texts(view)).toEqual(
      expect.arrayContaining([
        "Filtrer Demi-grand axe…",
        "Filtrer Masse de la planète…",
        "Mercure",
        "Vénus",
        "Saturne",
      ]),
    );
    localeProperty.value = "es";
    expect(texts(view)).toEqual(
      expect.arrayContaining(["Filtrar Semieje mayor…", "Filtrar Masa del planeta…", "Mercurio", "Tierra", "Saturno"]),
    );
  });
});

describe("screen-reader content", () => {
  it("reads the planet card, and leaves out a density that only restates an estimate", () => {
    const database = new ExoplanetDatabase();
    const card = new PlanetCardNode(database, 500);
    database.selectedPlanetProperty.value = CATALOG.indexOf("TRAPPIST-1 e");
    expect(paragraphs(card)).toContain("TRAPPIST-1 e");
    expect(paragraphs(card).some((p) => /^Planet radius: 0\.\d+ R⊕ \(Earth: 1\)$/.test(p))).toBe(true);
    expect(paragraphs(card).some((p) => p.includes("Density: "))).toBe(true);
    database.selectedPlanetProperty.value = CATALOG.indexOf("HD 49674 b");
    expect(paragraphs(card).some((p) => p.startsWith("Planet mass: ≥"))).toBe(true);
    expect(paragraphs(card).some((p) => p.includes("Density: "))).toBe(false);
    card.dispose();
  });

  it("says which column the table is sorted by, and which way", () => {
    const database = new ExoplanetDatabase();
    const table = new PlanetTableNode(new ExploreModel(database), preferences, 566);
    expect(names(table)).toContain("Sort by Discovery year (sorted descending)");
    database.sortBy(TableColumn.MASS);
    expect(names(table)).toContain("Sort by Planet mass (sorted ascending)");
    expect(names(table)).toContain("Sort by Discovery year");
  });

  it("names a bound button with its value as typed", () => {
    const criterion = new ExoplanetDatabase().filter.criterion(Quantity.MASS);
    const label = StringManager.getInstance().getExploreStrings().atLeastStringProperty;
    const field = new BoundField(criterion.minProperty, Quantity.MASS, label);
    expect(field.accessibleName).toBe("At least: any");
    criterion.minProperty.value = 1234.5;
    expect(field.accessibleName).toBe("At least: 1234.5");
    expect(texts(field)).toEqual(["1234.5"]);
    field.dispose();
  });

  it("reads the count of each method on the Counts screen", () => {
    const view = new CountsScreenView(new CountsModel(), { tandem: Tandem.OPT_OUT });
    for (const name of ["Transit", "Radial velocity", "Microlensing", "Imaging", "Other"]) {
      expect(paragraphs(view).some((p) => p.startsWith(`${name}: `) && p.endsWith("%)"))).toBe(true);
    }
  });

  it("reads the Plot Gallery caption", () => {
    const model = new PlotGalleryModel();
    const view = new PlotGalleryScreenView(model, { tandem: Tandem.OPT_OUT });
    const captions = StringManager.getInstance().getPlotGalleryStrings().presets;
    expect(paragraphs(view)).toContain(captions.massVsOrbit.captionStringProperty.value);
    model.presetProperty.value = GalleryPreset.enumeration.values.find(
      (p) => p.key === "keplersThirdLaw",
    ) as GalleryPreset;
    expect(paragraphs(view)).toContain(captions.keplersThirdLaw.captionStringProperty.value);
  });

  it("tells plotted planets from matching ones in the Plot Builder", () => {
    const model = new PlotBuilderModel(new ExoplanetDatabase(), () => undefined);
    const usable = Array.from({ length: CATALOG.size }, (_, i) => i).filter((i) =>
      [Quantity.SEMI_MAJOR_AXIS, Quantity.MASS].every((q) => CATALOG.value(i, q) > 0 && !CATALOG.isLimit(i, q)),
    ).length;
    expect(usable).toBeLessThan(CATALOG.size);
    expect(model.plottedCountProperty.value).toBe(usable);
    const summary = new PlotBuilderScreenSummaryContent(model);
    const grouped = (n: number): string => String(n).replace(/(\d)(\d{3})$/, "$1.$2");
    expect(summary.getVoicingDetailsString()).toMatch(new RegExp(`${grouped(usable)} have a usable value`));
  });
});
