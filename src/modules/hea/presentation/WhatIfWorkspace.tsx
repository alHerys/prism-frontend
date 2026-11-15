import { useNavigate, useSearchParams } from "react-router";
import type { Procurement } from "../../procurement/domain/models";
import { WhatIfWorkspaceView } from "./WhatIfWorkspaceView";
import { useWhatIfWorkspace } from "./useWhatIfWorkspace";

/**
 * The simulation page of one Pengadaan, starting from its Titik Awal. The open Skenario Tersimpan
 * tab is kept in the address as `skenario`, so the What-if list can open one directly.
 */
export function WhatIfWorkspace({
  procurementId,
  procurements,
  back,
}: {
  procurementId: string;
  procurements: readonly Procurement[];
  /** Where Kembali leads: the What-if list or the Pengadaan page the Evaluator came from. */
  back: string;
}) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const model = useWhatIfWorkspace({
    procurementId,
    procurements,
    scenarioId: params.get("skenario") ?? undefined,
    onScenario: (id) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (id) next.set("skenario", id);
          else next.delete("skenario");
          return next;
        },
        { replace: true },
      ),
  });
  return (
    <WhatIfWorkspaceView
      {...model}
      onBack={() => navigate(back)}
      onProcurement={(id) => navigate(`/what-if/${id}`)}
    />
  );
}
