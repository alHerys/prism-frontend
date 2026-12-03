import type { ReadingProgress } from "../../application/spreadsheet-ports";

/** One step of a reading on the upload card: done, under way, or still to come. */
export interface ReadingStepView {
  label: string;
  state: "DONE" | "NOW" | "TODO";
}

const RECEIVED = "Berkas diterima";
const SHEET = "Membaca isi sheet";
const TABLE = "Mengenali susunan tabel";
const CHECK = "Memeriksa hitungan";

/** The card step each news of the reader starts; `STORED` is past the last one. */
const STEP_UNDER_WAY: Record<ReadingProgress["step"], number> = {
  OPEN: 1,
  READ: 2,
  CHECK: 3,
  STORED: 4,
};

/**
 * The card's four steps, from the reader's news (data-contracts §22.9): the file is received
 * until the reader opens it, `OPEN` reads the sheet, `READ` recognises the table part by part,
 * `CHECK` checks the figures. A kept answer (`STORED`) finishes every step.
 */
export function readingSteps(progress: ReadingProgress | undefined): ReadingStepView[] {
  const table =
    progress?.step === "READ" && progress.parts > 1
      ? `${TABLE} (bagian ${progress.done} dari ${progress.parts})`
      : TABLE;
  const labels = [RECEIVED, SHEET, table, CHECK];
  const current = progress ? STEP_UNDER_WAY[progress.step] : 0;
  return labels.map((label, index) => ({
    label,
    state: index < current ? "DONE" : index === current ? "NOW" : "TODO",
  }));
}

/**
 * The rough time left, from the reader's estimate of the whole reading and the seconds gone. It
 * never counts below one second while the reading goes on: past the estimate it says "sebentar
 * lagi". Nothing before the reader's first estimate.
 */
export function timeLeft(progress: ReadingProgress | undefined, elapsed: number) {
  if (!progress?.seconds) return undefined;
  const left = progress.seconds - elapsed;
  if (left < 1) return "sebentar lagi";
  if (left < 90) return `sekitar ${Math.ceil(left)} detik lagi`;
  return `sekitar ${Math.round(left / 60)} menit lagi`;
}
