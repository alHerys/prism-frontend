import type * as React from "react";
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
  form: { name: string; number: string; functionName: string };
  setForm: React.Dispatch<
    React.SetStateAction<{ name: string; number: string; functionName: string }>
  >;
  busy: boolean;
  create: (e: React.FormEvent<Element>) => Promise<void>;
}
