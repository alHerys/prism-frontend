import type { Activity } from "../../modules/evaluations/domain/models";
import type { Procurement } from "../../modules/procurement/domain/models";
import type { DayCount } from "./history-statistics";

export interface HistoryFigure {
  label: string;
  value: number;
}

/** One part of a chart that filters the activity table when chosen. */
export interface HistoryChartPart {
  key: string;
  label: string;
  value: number;
  active: boolean;
}

export type HistoryChipKey = "module" | "procurement" | "date" | "type";

export interface HistoryChip {
  key: HistoryChipKey;
  label: string;
}

export interface HistoryFilters {
  query: string;
  module: string;
  procurement: string;
  start: string;
  end: string;
}

export interface HistoryPageModel {
  figures: HistoryFigure[];
  days: DayCount[];
  /** The day chosen on the chart: the date range covers exactly that day. */
  selectedDay?: string;
  toggleDay: (day: string) => void;
  types: HistoryChartPart[];
  toggleType: (type: string) => void;
  modules: HistoryChartPart[];
  toggleModule: (module: string) => void;

  filters: HistoryFilters;
  setFilter: (name: keyof HistoryFilters, value: string) => void;
  procurements: readonly Procurement[];
  chips: HistoryChip[];
  clearChip: (key: HistoryChipKey) => void;
  clearAll: () => void;

  total: number;
  rows: readonly Activity[];
  procurementName: (id?: string) => string;
  size: string;
  setSize: (size: string) => void;
  current: number;
  pages: number;
  setPage: (page: number) => void;
}
