import { ProcurementList } from "../../modules/procurement/presentation/ProcurementList";
import { useWorkStageExtras } from "./useWorkStageExtras";

export function ProcurementListPage() {
  return <ProcurementList extras={useWorkStageExtras()} />;
}
