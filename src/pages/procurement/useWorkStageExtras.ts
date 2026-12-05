import { useMemo } from "react";
import { useDriveBatchData } from "../../modules/documents/presentation/binding";
import { driveDrafts } from "../../modules/documents/application/queries";
import { useHistoricalPricesData } from "../../modules/historical-prices/presentation/binding";
import { oeStatusOf } from "../../modules/historical-prices/domain/oe-workspace";
import type { WorkStageExtras } from "../../modules/procurement/application/stage";

/** What the Tahap Kerja need beyond the Pengadaan data: Drive Drafts and OE Workspace Drafts. */
export function useWorkStageExtras() {
  const batches = useDriveBatchData();
  const bank = useHistoricalPricesData();
  return useMemo(() => {
    const procurementIds = new Set(bank.workspaceDrafts.map((draft) => draft.procurementId));
    return {
      driveDrafts: driveDrafts(batches),
      oeWorkspaceDrafts: [...procurementIds].filter(
        (id) => oeStatusOf(id, bank.workspaceDrafts, bank.documents) === "draft",
      ),
    } satisfies WorkStageExtras;
  }, [batches, bank]);
}
