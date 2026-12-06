import type { Procurement } from "../../procurement/domain/models";
import type { Preferences } from "../domain/models";
import type { Snapshot } from "../../evaluations/domain/models";
import type { SavedScenario, SavedScenarioDraft } from "./what-if";
import type { WhatIfReport } from "./what-if-report";

export interface HEAGateway {
  setPreferences(
    procurementId: string,
    values: Preferences,
    expectedRevision: number,
  ): Promise<Procurement>;
  confirmPreferences(procurementId: string, expectedRevision: number): Promise<Procurement>;
  evaluateHEA(procurementId: string, documentIds: string[]): Promise<Snapshot>;
}

/** Where Skenario Tersimpan are kept, for every user of the Pengadaan. */
export interface SavedScenarioGateway {
  /** Stores the record as it is, with a new id, the time it was saved and the Akun saving it. */
  save(draft: SavedScenarioDraft): Promise<SavedScenario>;
  remove(id: string): Promise<void>;
}

/** Writes the What-if PDF in the browser. */
export interface WhatIfReportWriter {
  pdf(report: WhatIfReport): Promise<Uint8Array>;
}
