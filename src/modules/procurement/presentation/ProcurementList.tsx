import type { WorkStageExtras } from "../application/stage";
import { ProcurementListView } from "./ProcurementListView";
import { useProcurementList } from "./useProcurementList";

/** `extras` carries the Drafts that live outside the Pengadaan data, for the Tahap Kerja. */
export function ProcurementList({ extras }: { extras?: WorkStageExtras }) {
  const model = useProcurementList(extras);
  return <ProcurementListView {...model} />;
}
