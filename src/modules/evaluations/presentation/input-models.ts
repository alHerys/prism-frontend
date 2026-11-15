import type { ReactNode } from "react";
import type { Procurement } from "../../procurement/domain/models";
import type { Snapshot } from "../domain/models";
export interface ResultPanelProps {
  snapshot: Snapshot;
  procurement: Procurement;
  /** More buttons beside Ekspor Excel and Lihat Detail on the Leaderboard HEA. */
  actions?: ReactNode;
}
