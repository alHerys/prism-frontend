import type { Procurement } from "../domain/models";
import type {
  ProcurementGroup,
  ProcurementListItem,
  ProcurementOverview,
  ProcurementSort,
} from "./procurement-overview";

export interface ProcurementListGroup extends ProcurementGroup {
  expanded: boolean;
}

export interface ProcurementListModel {
  /** The rows after search and sort. */
  items: readonly ProcurementListItem[];
  /** Per Fungsi only: the rows grouped by Fungsi, in the order shown. */
  groups: readonly ProcurementListGroup[] | undefined;
  /** Folds or opens a group. Every group is open when the page opens. */
  toggleGroup: (functionName: string) => void;
  /** Every Pengadaan in the session, to tell "none yet" from "none found". */
  total: number;
  search: string;
  setSearch: (value: string) => void;
  sort: ProcurementSort;
  setSort: (value: ProcurementSort) => void;
  selectedId: string | null;
  /** The one row Tab reaches: the selected one, or the first shown while it is folded away. */
  tabStopId: string | null;
  select: (id: string) => void;
  openProcurement: (id: string) => void;
  preview: ProcurementOverview | undefined;
  open: boolean;
  setOpen: (value: boolean) => void;
  /** Opens the Pengadaan just made in Tambah pengadaan. */
  created: (procurement: Procurement) => void;
}
