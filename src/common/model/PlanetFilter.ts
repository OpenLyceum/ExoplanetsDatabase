/**
 * PlanetFilter.ts
 *
 * Every filter the table and the Plot Builder apply: a range criterion per quantity, which
 * discovery methods to show, and whether planets whose mass was estimated from their radius are
 * hidden. `changedEmitter` fires after any change, once per action.
 */

import { BooleanProperty, Emitter } from "scenerystack/axon";
import { DiscoveryMethod } from "./DiscoveryMethod.js";
import type { ExoplanetCatalog } from "./ExoplanetCatalog.js";
import type { FilterPreset } from "./FilterPreset.js";
import { Quantity } from "./Quantity.js";
import { RangeCriterion } from "./RangeCriterion.js";

/**
 * Why one filter-box entry does not reproduce the sim's filter:
 * - `oneAtATime`: `text` lists several methods, and the box takes one of them at a time;
 * - `oneAtATimeWithoutOther`: the same, and the sim also shows Other, which has no single value to type;
 * - `otherOnly`: only Other is shown, so there is nothing to type;
 * - `noMethods`: no method is shown, so there is nothing to type;
 * - `limitsKept`: the archive keeps upper and lower limits, which the sim leaves out.
 */
type ArchiveNote = "oneAtATime" | "oneAtATimeWithoutOther" | "otherOnly" | "noMethods" | "limitsKept";

/** One line of "what to type in the archive". */
export type ArchiveFilter = {
  /** Column title in the archive's table. */
  readonly column: string;
  /** Text for that column's filter box; empty when nothing typed there would match. */
  readonly text: string;
  /** Set when typing `text` gives a different result from the sim's. */
  readonly note: ArchiveNote | null;
};

/**
 * Archive column that holds a planet's mass reference ("Calculated Value" when estimated).
 * @internal Exported for unit tests; not part of the application API.
 */
export const MASS_REFERENCE_COLUMN = "Planet Mass or Mass*sin(i) Reference";

export class PlanetFilter {
  public readonly criteria: ReadonlyMap<Quantity, RangeCriterion>;
  public readonly methodVisibleProperties: ReadonlyMap<DiscoveryMethod, BooleanProperty>;

  /** Hide planets whose mass the archive estimated from a mass–radius relation. */
  public readonly measuredMassOnlyProperty = new BooleanProperty(false);

  /** Fires after any criterion, method or the mass toggle changes. */
  public readonly changedEmitter = new Emitter();

  private batching = false;
  private changedInBatch = false;

  public constructor() {
    this.criteria = new Map(Quantity.enumeration.values.map((q) => [q, new RangeCriterion(q)]));
    this.methodVisibleProperties = new Map(
      DiscoveryMethod.enumeration.values.map((m) => [m, new BooleanProperty(true)]),
    );
    const changed = (): void => {
      if (this.batching) {
        this.changedInBatch = true;
      } else {
        this.changedEmitter.emit();
      }
    };
    for (const criterion of this.criteria.values()) {
      criterion.changedEmitter.addListener(changed);
    }
    for (const property of [this.measuredMassOnlyProperty, ...this.methodVisibleProperties.values()]) {
      property.lazyLink(changed);
    }
  }

  public criterion(quantity: Quantity): RangeCriterion {
    const criterion = this.criteria.get(quantity);
    if (!criterion) {
      throw new Error(`No criterion for ${quantity.key}`);
    }
    return criterion;
  }

  public methodVisibleProperty(method: DiscoveryMethod): BooleanProperty {
    const property = this.methodVisibleProperties.get(method);
    if (!property) {
      throw new Error(`No method toggle for ${method.key}`);
    }
    return property;
  }

  /** The active range criteria, in Quantity order. */
  public get activeCriteria(): RangeCriterion[] {
    return [...this.criteria.values()].filter((criterion) => criterion.isActive);
  }

  /** Whether any filter at all is applied. */
  public get isActive(): boolean {
    return (
      this.activeCriteria.length > 0 ||
      this.measuredMassOnlyProperty.value ||
      [...this.methodVisibleProperties.values()].some((property) => !property.value)
    );
  }

  /** Indices of the catalog's planets that pass every filter, in catalog order. */
  public matches(catalog: ExoplanetCatalog): Uint32Array {
    const active = this.activeCriteria.map((criterion) => ({ criterion, column: catalog.column(criterion.quantity) }));
    const visibleMethods = new Set(this.visibleMethods);
    const measuredOnly = this.measuredMassOnlyProperty.value;
    const result: number[] = [];
    for (let i = 0; i < catalog.size; i++) {
      if (!visibleMethods.has(catalog.methods[i] as DiscoveryMethod)) {
        continue;
      }
      if (measuredOnly && !catalog.hasMeasuredMass(i)) {
        continue;
      }
      if (active.every(({ criterion, column }) => criterion.accepts(column[i] ?? Number.NaN))) {
        result.push(i);
      }
    }
    return Uint32Array.from(result);
  }

  /** The methods whose planets are shown, in DiscoveryMethod order. */
  public get visibleMethods(): DiscoveryMethod[] {
    return [...this.methodVisibleProperties].filter(([, property]) => property.value).map(([method]) => method);
  }

  /** The method checkboxes written for the archive's table, or null when every method is shown. */
  public get methodArchiveFilter(): ArchiveFilter | null {
    const shown = this.visibleMethods;
    if (shown.length === this.methodVisibleProperties.size) {
      return null;
    }
    const names = shown.flatMap((method) => (method.archiveName === null ? [] : [`'${method.archiveName}'`]));
    const showsOther = names.length < shown.length;
    let note: ArchiveNote | null = null;
    if (shown.length === 0) {
      note = "noMethods";
    } else if (names.length === 0) {
      note = "otherOnly";
    } else if (showsOther) {
      note = "oneAtATimeWithoutOther";
    } else if (names.length > 1) {
      note = "oneAtATime";
    }
    return { column: "Discovery Method", text: names.join(", "), note };
  }

  /** The measured-mass toggle written for the archive's table, or null when it is off. */
  public get massArchiveFilter(): ArchiveFilter | null {
    return this.measuredMassOnlyProperty.value
      ? { column: MASS_REFERENCE_COLUMN, text: "!=calculated", note: "limitsKept" }
      : null;
  }

  /** Replaces every range criterion with the preset's (methods and the mass toggle are kept). */
  public applyPreset(preset: FilterPreset): void {
    this.batch(() => {
      for (const criterion of this.criteria.values()) {
        criterion.reset();
      }
      for (const range of preset.ranges) {
        const criterion = this.criterion(range.quantity);
        criterion.setRange(range.min, range.max);
        criterion.requireValueProperty.value = range.requireValue ?? false;
      }
    });
  }

  /** Removes every filter. */
  public reset(): void {
    this.batch(() => {
      for (const criterion of this.criteria.values()) {
        criterion.reset();
      }
      for (const property of this.methodVisibleProperties.values()) {
        property.reset();
      }
      this.measuredMassOnlyProperty.reset();
    });
  }

  /** Runs several changes and notifies once at the end, so no half-applied filter is ever counted. */
  private batch(change: () => void): void {
    this.batching = true;
    this.changedInBatch = false;
    change();
    this.batching = false;
    if (this.changedInBatch) {
      this.changedEmitter.emit();
    }
  }
}
