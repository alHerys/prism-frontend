import type { ProcurementStage } from "../../modules/procurement/application/stage";

export interface HeroCount {
  label: string;
  value: number;
  to: string;
}

export interface QuickAction {
  key: "add" | "bank" | "what-if" | "history";
  label: string;
  to: string;
  count?: string;
}

export interface RecentProcurement {
  id: string;
  name: string;
  number: string;
  functionName: string;
  vendors: string[];
  /** Active documents of the Pengadaan. */
  documents: number;
  confirmed: number;
  review: number;
  stage: ProcurementStage;
  stageLabel: string;
  lastActivity: string;
}

export interface ActivityRow {
  id: string;
  summary: string;
  createdAt: string;
  module: string;
  type: string;
  file?: "pdf" | "xls";
  procurement?: { name: string; functionName: string };
  to: string;
}

export interface DocumentKindCount {
  kind: "FORM_A5" | "OE" | "OFFER";
  label: string;
  confirmed: number;
  total: number;
}

export interface DocumentSummary {
  confirmed: number;
  review: number;
  kinds: DocumentKindCount[];
}

export interface DashboardModel {
  date: string;
  greeting: string;
  hero: HeroCount[];
  quickActions: QuickAction[];
  recent: RecentProcurement[];
  activities: ActivityRow[];
  documents: DocumentSummary;
  /** Date and time of an activity in the Evaluator's time zone. */
  activityTime(value: string): string;
}
