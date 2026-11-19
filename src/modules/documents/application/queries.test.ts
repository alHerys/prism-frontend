import { expect, it } from "vitest";
import type { DocumentRecord } from "../domain/models";
import { procurementDocuments } from "./queries";
import type { DocumentsData } from "./queries";

let sequence = 0;
const document = (patch: Partial<DocumentRecord> & Pick<DocumentRecord, "kind">) =>
  ({
    id: `doc-${++sequence}`,
    procurementId: "proc",
    name: `${patch.kind}.pdf`,
    ...patch,
  }) as DocumentRecord;
const vendor = (id: string, name: string, procurementId = "proc") => ({ id, name, procurementId });

it("reads the OE and the current Form A5 and Rincian Penawaran of each Vendor", () => {
  const data: DocumentsData = {
    procurements: [],
    vendors: [
      vendor("v-arus", "PT Arus Contoh"),
      vendor("v-bayu", "CV Bayu Contoh"),
      vendor("v-lain", "PT Arus Contoh", "proc-lain"),
    ],
    documents: [
      document({ kind: "OE" }),
      document({ kind: "FORM_A5", vendorId: "v-arus" }),
      document({ kind: "OFFER", vendorId: "v-arus", supersededBy: "doc-baru" }),
      document({ kind: "OFFER", vendorId: "v-bayu" }),
      document({ kind: "FORM_A5", vendorId: "v-bayu", removedAt: "2026-11-19T03:00:00.000Z" }),
      document({ kind: "OFFER", vendorId: "v-lain", procurementId: "proc-lain" }),
    ],
  };
  expect(procurementDocuments(data, "proc")).toEqual({
    oe: true,
    vendors: [
      { name: "PT Arus Contoh", formA5: true, offer: false },
      { name: "CV Bayu Contoh", formA5: false, offer: true },
    ],
  });
  expect(procurementDocuments(data, "proc-lain")).toEqual({
    oe: false,
    vendors: [{ name: "PT Arus Contoh", formA5: false, offer: true }],
  });
});
