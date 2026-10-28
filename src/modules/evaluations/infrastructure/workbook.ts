import { requirePriceSnapshot } from "../../price-deviation/application/queries";
import { downloadBytes } from "../../../infrastructure/browser/download";
import type { Procurement } from "../../procurement/domain/models";
import type { Snapshot } from "../domain/models";
import { buildHEAReport } from "../application/hea-report";
import { addHEAWorksheet } from "./hea-workbook";
import { buildPriceDeviationReport } from "../application/price-deviation-report";
import { addPriceDeviationWorksheet } from "./price-workbook";
import { buildAuditReport } from "../application/audit-report";
import { addAuditWorksheet } from "./audit-workbook";
export async function buildSnapshotWorkbook(
  snapshot: Snapshot,
  procurement: Pick<Procurement, "name" | "number">,
) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "PRISM";
  workbook.created = new Date(snapshot.createdAt);
  workbook.modified = new Date(snapshot.createdAt);
  if (snapshot.module === "PRICE_DEVIATION") {
    addPriceDeviationWorksheet(workbook, buildPriceDeviationReport(snapshot));
    return workbook;
  }
  if (snapshot.module === "HEA") addHEAWorksheet(workbook, buildHEAReport(snapshot, procurement));
  for (const sheet of buildAuditReport(snapshot, procurement)) {
    addAuditWorksheet(workbook, sheet);
  }
  return workbook;
}
export async function previewHEAReport(
  snapshot: Snapshot,
  procurement: Pick<Procurement, "name" | "number">,
) {
  const { renderHEAPdf } = await import("./hea-pdf");
  return renderHEAPdf(buildHEAReport(snapshot, procurement));
}
export async function downloadSnapshot(
  snapshot: Snapshot,
  procurement: Pick<Procurement, "name" | "number">,
) {
  const workbook = await buildSnapshotWorkbook(snapshot, procurement);
  const bytes = await workbook.xlsx.writeBuffer();
  downloadBytes(new Uint8Array(bytes), snapshotWorkbookFilename(snapshot, procurement));
}

export function snapshotWorkbookFilename(
  snapshot: Snapshot,
  procurement: Pick<Procurement, "number">,
) {
  const vendor =
    snapshot.module === "PRICE_DEVIATION"
      ? `-${requirePriceSnapshot(snapshot)
          .vendorName.replace(/[^\w-]/g, "-")
          .slice(0, 80)}`
      : "";
  return `PRISM-${snapshot.module}-${procurement.number.replace(/[^\w-]/g, "-")}-${snapshot.id.replace(/[^\w-]/g, "-")}${vendor}.xlsx`;
}
