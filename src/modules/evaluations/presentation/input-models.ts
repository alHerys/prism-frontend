import type { Procurement } from "../../procurement/domain/models";
import type { Snapshot } from "../domain/models";
export interface ResultPanelProps {
  snapshot: Snapshot;
  procurement: Procurement;
}
