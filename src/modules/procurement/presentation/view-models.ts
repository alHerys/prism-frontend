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
  form: ProcurementForm;
  setForm: React.Dispatch<React.SetStateAction<ProcurementForm>>;
  busy: boolean;
  create: (e: React.FormEvent<Element>) => Promise<void>;
}

export interface ProcurementForm {
  name: string;
  number: string;
  functionName: string;
  goods: boolean;
  services: boolean;
}
