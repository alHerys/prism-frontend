import type { Procurement } from "../domain/models";
import type {
  ProcurementListItem,
  ProcurementOverview,
  ProcurementSort,
} from "./procurement-overview";

export interface ProcurementListModel {
  /** The rows after search and sort. */
  items: readonly ProcurementListItem[];
  /** Every Pengadaan in the session, to tell "none yet" from "none found". */
  total: number;
  search: string;
  setSearch: (value: string) => void;
  sort: ProcurementSort;
  setSort: (value: ProcurementSort) => void;
  selectedId: string | null;
  select: (id: string) => void;
  openProcurement: (id: string) => void;
  preview: ProcurementOverview | undefined;
  open: boolean;
  setOpen: (value: boolean) => void;
  /** Opens the Pengadaan just made in Tambah pengadaan. */
  created: (procurement: Procurement) => void;
}
