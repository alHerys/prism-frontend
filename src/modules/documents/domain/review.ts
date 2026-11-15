import { reviewDataState } from "./models";
import type { A5Values, DocumentRecord } from "./models";
import { copy, DomainError } from "../../../shared/kernel/validation";
import { oeIssues } from "./owner-estimate";
import {
  costDifferenceWarnings,
  ensurePrintedCostComponents,
  formA5Warnings,
  reconciledA5Values,
  sameA5Values,
  validateA5Values,
} from "./cost-components";
/**
 * The warnings a Form A5 carries once reviewed with these values: those from extraction, then
 * each printed total more than Rp5 off the computed one.
 */
export function reviewWarnings(current: DocumentRecord, values: A5Values) {
  const previous = costDifferenceWarnings(current.reviewed);
  return formA5Warnings(
    current.warnings.filter((warning) => !previous.includes(warning)),
    values,
  );
}
export function reviewedDocument(
  current: DocumentRecord,
  values: A5Values,
): DocumentRecord | undefined {
  if (!current.candidate) throw new DomainError("WRONG_KIND", "Dokumen ini bukan Form A5.");
  validateA5Values(values);
  ensurePrintedCostComponents(current.candidate, values);
  const reviewed = reconciledA5Values(values);
  if (current.reviewed && sameA5Values(reviewed, current.reviewed)) return undefined;
  return {
    ...copy(current),
    reviewed: copy(reviewed),
    warnings: reviewWarnings(current, reviewed),
    revision: current.revision + 1,
    status: "REVIEW_REQUIRED",
    acknowledged: false,
  };
}
export type ReviewExitState = "confirm" | "settled" | "unresolved" | "unavailable";
/** What leaving the review screen means for a document the Evaluator has opened. */
export function reviewExitState(document: DocumentRecord): ReviewExitState {
  if (document.removedAt || document.supersededBy) return "settled";
  if (!["FORM_A5", "OE", "OFFER"].includes(document.kind)) return "settled";
  const tableSettled =
    document.kind !== "OFFER" || document.offerSpreadsheet?.status !== "REVIEW_REQUIRED";
  if (document.status === "CONFIRMED" && tableSettled) return "settled";
  const data = reviewDataState(document);
  return data === "complete" ? "confirm" : data;
}
export function confirmedDocument(
  current: DocumentRecord,
  acknowledged: boolean,
): DocumentRecord | undefined {
  if (
    current.kind === "OE" &&
    current.ownerEstimate &&
    oeIssues(current.ownerEstimate.reviewed ?? current.ownerEstimate.candidate).length
  )
    throw new DomainError(
      "OE_UNRESOLVED",
      "Periksa sel OE yang nilainya belum tersedia sebelum konfirmasi.",
    );
  if (current.status === "CONFIRMED") return undefined;
  if (current.warnings.length && !acknowledged)
    throw new DomainError("WARNING_REQUIRED", "Verifikasi seluruh peringatan sebelum konfirmasi.");
  return { ...copy(current), status: "CONFIRMED", acknowledged };
}
