// @vitest-environment node
import { expect, it } from "vitest";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import { buildAuditReport } from "../application/audit-report";
import { buildHEAReport } from "../application/hea-report";
import type { Snapshot } from "../domain/models";
import { buildSnapshotWorkbook } from "./workbook";

const asDewi = { accountId: "akun-dewi", name: "Dewi Anggraini" };
const asBayu = { accountId: "akun-bayu", name: "Bayu Pratama" };

async function workbookContent(snapshot: Snapshot, procurement: { name: string; number: string }) {
  const workbook = await buildSnapshotWorkbook(snapshot, procurement);
  return workbook.worksheets.map((sheet) => ({
    name: sheet.name,
    values: JSON.stringify(sheet.getSheetValues()),
  }));
}

it("keeps the PDF, Excel and audit reports the same whoever calculated the result", async () => {
  const runtime = createLocalRuntime(true, true);
  const { snapshots, procurements } = runtime.procurement.queries.getSnapshot();
  for (const module of ["HEA", "PRICE_DEVIATION"] as const) {
    const result = snapshots.find((s) => s.module === module)!;
    const procurement = procurements.find((p) => p.id === result.procurementId)!;
    const by = (actor: Snapshot["actor"]): Snapshot => ({ ...result, actor });

    const reference = await workbookContent(by(null), procurement);
    expect(await workbookContent(by(asDewi), procurement)).toEqual(reference);
    expect(await workbookContent(by(asBayu), procurement)).toEqual(reference);
    expect(buildAuditReport(by(asDewi), procurement)).toEqual(
      buildAuditReport(by(null), procurement),
    );
    if (module === "HEA")
      // The PDF is drawn from this report alone.
      expect(buildHEAReport(by(asDewi), procurement)).toEqual(
        buildHEAReport(by(null), procurement),
      );
  }
});
