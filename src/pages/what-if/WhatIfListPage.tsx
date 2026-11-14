import { useProcurementData } from "../../modules/procurement/presentation/binding";
import { WhatIfList } from "../../modules/hea/presentation/WhatIfList";

export default function WhatIfListPage() {
  const { procurements } = useProcurementData();
  return <WhatIfList procurements={procurements} />;
}
