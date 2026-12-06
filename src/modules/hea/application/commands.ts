import type { HEAGateway, SavedScenarioGateway } from "./ports";
import type { WhatIfReportInput } from "./what-if-report";
import type { Preferences } from "../domain/models";
import type { Snapshot } from "../../evaluations/domain/models";
import type { SavedScenario, WhatIf, WhatIfWorkspace } from "./what-if";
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
  /** Simpan skenario: a new Skenario Tersimpan of the simulation. The name is required. */
  saveScenario(
    workspace: WhatIfWorkspace,
    input: { name: string; note: string },
  ): Promise<SavedScenario>;
  removeScenario: SavedScenarioGateway["remove"];
  /**
   * Ekspor PDF: the What-if PDF of the simulation as given, saved or not. Nothing is saved and no
   * Riwayat Aktivitas is recorded.
   */
  previewWhatIf(input: WhatIfReportInput): Promise<Uint8Array>;
}
