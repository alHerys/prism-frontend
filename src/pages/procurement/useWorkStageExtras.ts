import { useMemo } from "react";
import { useDriveBatchData } from "../../modules/documents/presentation/binding";
import { driveDrafts } from "../../modules/documents/application/queries";
import { useHEACommands, useHEAData } from "../../modules/hea/presentation/binding";
import { useHistoricalPricesData } from "../../modules/historical-prices/presentation/binding";
import { oeStatusOf } from "../../modules/historical-prices/domain/oe-workspace";
import type { WorkStageExtras } from "../../modules/procurement/application/stage";
import { useProcurementData } from "../../modules/procurement/presentation/binding";

/**
 * What the Tahap Kerja need beyond the Pengadaan data: Drive Drafts, OE Workspace Drafts, and the
 * Pengadaan What-if can start from.
 */
export function useWorkStageExtras() {
  const batches = useDriveBatchData();
  const bank = useHistoricalPricesData();
  const { whatIf } = useHEACommands();
  const { snapshots } = useHEAData();
  const { procurements } = useProcurementData();
  return useMemo(() => {
    const procurementIds = new Set(bank.workspaceDrafts.map((draft) => draft.procurementId));
    return {
      driveDrafts: driveDrafts(batches),
      oeWorkspaceDrafts: [...procurementIds].filter(
        (id) => oeStatusOf(id, bank.workspaceDrafts, bank.documents) === "draft",
      ),
      whatIfReady: whatIf
        .entries(procurements, snapshots)
        .filter((entry) => entry.status === "ready")
        .map((entry) => entry.procurement.id),
    } satisfies WorkStageExtras;
  }, [batches, bank, whatIf, procurements, snapshots]);
}
