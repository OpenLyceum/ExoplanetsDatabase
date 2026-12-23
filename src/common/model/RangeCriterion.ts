/**
 * RangeCriterion.ts
 *
 * One column's filter: an optional minimum, an optional maximum (both inclusive), and whether
 * planets with no value are hidden. It is the sim's version of the box the archive's table puts
 * under each column header, and it can write itself in that box's syntax.
 */

import { BooleanProperty, Emitter, Property } from "scenerystack/axon";
import type { Quantity } from "./Quantity.js";

/**
 * A bound exactly as typed: plain digits, no grouping, no rounding. The dialog, the filter summary
 * and the archive text all use it, so they always show the same number.
 */
export const formatBound = (value: number): string => String(value);

export class RangeCriterion {
  private batching = false;
  private changedInBatch = false;
  public readonly quantity: Quantity;

  /** The bounds as typed. They may be reversed (minimum above maximum); see `lower` and `upper`. */
  public readonly minProperty = new Property<number | null>(null);
  public readonly maxProperty = new Property<number | null>(null);

  /** Hide planets with no value (the archive's "not null"). Implied whenever a bound is set. */
  public readonly requireValueProperty = new BooleanProperty(false);

  /** Fires after a change; once for setRange() and reset(), which may change several Properties. */
  public readonly changedEmitter = new Emitter();

  public constructor(quantity: Quantity) {
    this.quantity = quantity;
    const changed = (): void => {
      if (this.batching) {
        this.changedInBatch = true;
      } else {
        this.changedEmitter.emit();
      }
    };
    this.minProperty.lazyLink(changed);
    this.maxProperty.lazyLink(changed);
    this.requireValueProperty.lazyLink(changed);
  }

  /** Whether the bounds were typed the wrong way round (minimum above maximum). */
  public get isReversed(): boolean {
    const min = this.minProperty.value;
    const max = this.maxProperty.value;
    return min !== null && max !== null && min > max;
  }

  /** Smallest value that passes, or null for no lower bound. */
  public get lower(): number | null {
    return this.isReversed ? this.maxProperty.value : this.minProperty.value;
  }

  /** Largest value that passes, or null for no upper bound. */
  public get upper(): number | null {
    return this.isReversed ? this.minProperty.value : this.maxProperty.value;
  }

  /** Whether this criterion removes any planet. */
  public get isActive(): boolean {
    return this.minProperty.value !== null || this.maxProperty.value !== null || this.requireValueProperty.value;
  }

  public accepts(value: number): boolean {
    if (Number.isNaN(value)) {
      return !this.isActive;
    }
    const { lower, upper } = this;
    return (lower === null || value >= lower) && (upper === null || value <= upper);
  }

  /** What to type in the archive's filter box for this column, or null when inactive. */
  public get archiveSyntax(): string | null {
    const { lower, upper } = this;
    if (lower !== null && upper !== null) {
      return `between ${formatBound(lower)} and ${formatBound(upper)}`;
    }
    if (lower !== null) {
      return `>=${formatBound(lower)}`;
    }
    if (upper !== null) {
      return `<=${formatBound(upper)}`;
    }
    return this.requireValueProperty.value ? "not null" : null;
  }

  /** Sets both bounds (null for no bound). */
  public setRange(min: number | null, max: number | null): void {
    this.batch(() => {
      this.minProperty.value = min;
      this.maxProperty.value = max;
    });
  }

  public reset(): void {
    this.batch(() => {
      this.minProperty.reset();
      this.maxProperty.reset();
      this.requireValueProperty.reset();
    });
  }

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
