import type { Procurement } from "../../procurement/domain/models";
import { WhatIfListView } from "./WhatIfListView";
import { useWhatIfList } from "./useWhatIfList";

/** Every Pengadaan with its Titik Awal; a ready one opens its What-if. */
export function WhatIfList({ procurements }: { procurements: readonly Procurement[] }) {
  const model = useWhatIfList(procurements);
  return <WhatIfListView {...model} />;
}
