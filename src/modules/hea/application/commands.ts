import type { HEAGateway } from "./ports";
import type { Preferences } from "../domain/models";
import type { Snapshot } from "../../evaluations/domain/models";
import type { WhatIf } from "./what-if";
export interface HEAUseCases {
  setPreferences: HEAGateway["setPreferences"];
  confirmPreferences: HEAGateway["confirmPreferences"];
  evaluateHEA: HEAGateway["evaluateHEA"];
  evaluateWithPreferences(input: {
    procurementId: string;
    preferences: Preferences;
    expectedRevision: number;
    documentIds: string[];
  }): Promise<Snapshot>;
  /** What-if: the list of Pengadaan and the simulation that starts from a Titik Awal. */
  whatIf: WhatIf;
}
