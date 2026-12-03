import { folderFileFailed } from "../../domain/folder";
import type {
  FolderReadProgress,
  FolderFile,
  FolderFileFormat,
  FolderFileProblem,
  FolderFileProgress,
  FolderFileRole,
} from "../../domain/folder";
import { readingSteps, timeLeft } from "../reading/progress";
import type { ReadingStepView } from "../reading/progress";

const PDF_STEPS = ["Berkas diterima", "Memeriksa berkas"];

/**
 * The steps of a chosen file while it is read: a workbook's are the upload card's four (data-
 * contracts §22.9); a PDF is received, then checked.
 */
export function fileSteps(
  format: FolderFileFormat,
  progress: Extract<FolderFileProgress, { state: "READING" }>,
): ReadingStepView[] {
  if (format === "PDF") {
    const current = progress.step === null ? 0 : 1;
    return PDF_STEPS.map((label, index) => ({
      label,
      state: index < current ? "DONE" : index === current ? "NOW" : "TODO",
    }));
  }
  return readingSteps(
    progress.step === null
      ? undefined
      : {
          step: progress.step,
          done: progress.done ?? 0,
          parts: progress.parts ?? 1,
          seconds: progress.seconds ?? 0,
        },
  );
}

/** What a read file turned out to be: a kind it is used as, not used, or not read. */
type Outcome = Exclude<FolderFileRole, "OTHER"> | "UNUSED" | "FAILED";

/** The label of each outcome, in the order of the summary's tiles. */
export const OUTCOME_LABELS: Record<Outcome, string> = {
  OE: "OE",
  VENDOR_BID: "Rincian Penawaran",
  FORM_A5: "Form A5",
  UNUSED: "Tidak dipakai",
  FAILED: "Berkas belum bisa dibaca.",
};

function outcomeOf(file: {
  role: FolderFileRole;
  problem: FolderFileProblem | null;
  notRead?: true;
}): Outcome {
  if (folderFileFailed(file)) return "FAILED";
  if (file.problem !== null || file.role === "OTHER") return "UNUSED";
  return file.role;
}

/** What a read file turned out to be, or that it could not be read. */
export function fileOutcome(file: Parameters<typeof outcomeOf>[0]) {
  const outcome = outcomeOf(file);
  return { label: OUTCOME_LABELS[outcome], failed: outcome === "FAILED" };
}

/** The end summary: how many files of each kind, and those that could not be read. */
export function readingSummary(files: FolderFile[]) {
  const counts = { OE: 0, VENDOR_BID: 0, FORM_A5: 0, UNUSED: 0 };
  const failed: FolderFile[] = [];
  for (const file of files) {
    const outcome = outcomeOf(file);
    if (outcome === "FAILED") failed.push(file);
    else counts[outcome] += 1;
  }
  return { total: files.length, counts, failed };
}

/**
 * The rough time left of the chosen files: from the pace of the files read so far, or before the
 * first one ends, from the reader's estimate of the files under way.
 */
export function timeLeftOfFolder(progress: FolderReadProgress, elapsed: number) {
  if (progress.read > 0) {
    const left = (elapsed / progress.read) * (progress.total - progress.read);
    return timeLeft({ step: "READ", done: 0, parts: 1, seconds: elapsed + left }, elapsed);
  }
  const estimates = (progress.files ?? []).flatMap((file) =>
    file.state === "READING" && file.seconds ? [file.seconds] : [],
  );
  if (!estimates.length) return undefined;
  return timeLeft({ step: "READ", done: 0, parts: 1, seconds: Math.max(...estimates) }, elapsed);
}
