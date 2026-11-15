import type { A5Values } from "../../documents/domain/models";
import type { ResultRow } from "../../evaluations/domain/models";
import type { Preferences } from "../domain/models";

export interface HEACalculationInput {
  vendorId: string;
  vendorName: string;
  source: string;
  values: A5Values;
}

export interface HEACalculator {
  /** Minimum TKDN barang and jasa for Preferensi, as ratios. */
  readonly thresholds: { readonly goods: string; readonly services: string };
  evaluate(inputs: readonly HEACalculationInput[], preferences: Preferences): ResultRow[];
  /**
   * What-if: the same formula, Preferensi, thresholds and ranking as evaluate. After edits the
   * simulated TKDN can leave 0–1, so it is not checked as a ratio.
   */
  simulate(inputs: readonly HEACalculationInput[], preferences: Preferences): ResultRow[];
}
