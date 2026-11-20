import type { ProcurementStage } from "../../modules/procurement/application/stage";

export interface HeroCount {
  label: string;
  value: number;
  to: string;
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
  /** Name of the Akun that did it, as recorded then. */
  actor?: string;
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

export type PendingTone = "pending" | "error" | "confirmed";

/** One piece of unfinished work and the screen where it is done. */
export interface PendingTask {
  key: string;
  title: string;
  tags: string[];
  tone: PendingTone;
  action: string;
  to: string;
}

/** A Pengadaan that still has work left, with what it lacks in short. */
export interface PendingProcurement {
  id: string;
  name: string;
  number: string;
  functionName: string;
  to: string;
  chips: { text: string; tone: PendingTone }[];
  tasks: PendingTask[];
}

export interface PendingWork {
  /** Pieces of work across every Pengadaan. */
  total: number;
  procurements: PendingProcurement[];
}

export interface DashboardModel {
  date: string;
  greeting: string;
  hero: HeroCount[];
  recent: RecentProcurement[];
  pending: PendingWork;
  activities: ActivityRow[];
  documents: DocumentSummary;
  /** Date and time of an activity in the Evaluator's time zone. */
  activityTime(value: string): string;
}
