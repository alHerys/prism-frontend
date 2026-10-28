import type { Procurement } from "../domain/models";
import type { ReactNode } from "react";
export interface ProcurementTableProps {
  items: readonly Procurement[];
  search?: string;
  onSearchChange?: (value: string) => void;
  searchLabel?: string;
  children?: ReactNode;
}
