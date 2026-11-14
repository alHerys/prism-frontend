import { useParams, useSearchParams } from "react-router";
import { useProcurementData } from "../../modules/procurement/presentation/binding";
import { WhatIfWorkspace } from "../../modules/hea/presentation/WhatIfWorkspace";

/** Kembali returns to the HEA section of the Pengadaan page when the Evaluator came from there. */
export default function WhatIfPage() {
  const { procurementId = "" } = useParams();
  const [params] = useSearchParams();
  const { procurements } = useProcurementData();
  const back =
    params.get("dari") === "pengadaan" ? `/pengadaan/${procurementId}?tab=hea` : "/what-if";
  // A simulation belongs to one Pengadaan: choosing another starts from its own Titik Awal.
  return (
    <WhatIfWorkspace
      key={procurementId}
      procurementId={procurementId}
      procurements={procurements}
      back={back}
    />
  );
}
