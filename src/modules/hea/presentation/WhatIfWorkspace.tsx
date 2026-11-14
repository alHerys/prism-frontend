import { useNavigate } from "react-router";
import type { Procurement } from "../../procurement/domain/models";
import { WhatIfWorkspaceView } from "./WhatIfWorkspaceView";
import { useWhatIfWorkspace } from "./useWhatIfWorkspace";

/** The simulation page of one Pengadaan, starting from its Titik Awal. */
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
  const model = useWhatIfWorkspace({ procurementId, procurements });
  return (
    <WhatIfWorkspaceView
      {...model}
      onBack={() => navigate(back)}
      onProcurement={(id) => navigate(`/what-if/${id}`)}
    />
  );
}
