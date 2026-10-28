import type { HEAGateway } from "./ports";
import type { Preferences } from "../domain/models";
import type { Snapshot } from "../../evaluations/domain/models";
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
}
