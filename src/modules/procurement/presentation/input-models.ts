import type { Procurement } from "../domain/models";
export interface ProcurementTableProps {
  items: readonly Procurement[];
  search?: string;
  onSearchChange?: (value: string) => void;
  searchLabel?: string;
}
