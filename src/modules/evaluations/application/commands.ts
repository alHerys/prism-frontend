import type { Snapshot } from "../domain/models";
export interface EvaluationsUseCases {
  previewHEA(snapshot: Snapshot): Promise<Uint8Array>;
  exportSnapshot(snapshot: Snapshot): Promise<void>;
}
