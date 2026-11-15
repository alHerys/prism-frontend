import { expect, it } from "vitest";
import type { DocumentRecord } from "./models";
import { confirmedDocument, reviewedDocument, reviewExitState } from "./review";

const base = {
  status: "REVIEW_REQUIRED",
  warnings: [],
} as unknown as DocumentRecord;
const sheet = (state: "AVAILABLE" | "UNAVAILABLE") => ({
  candidate: {
    rows: [
      {
        id: "r",
        description: "Pekerjaan",
        material: { state, value: "1" },
        service: { state: "AVAILABLE", value: "1" },
      },
    ],
  },
});
const oe = (state: "AVAILABLE" | "UNAVAILABLE") =>
  ({ ...base, kind: "OE", ownerEstimate: sheet(state) }) as unknown as DocumentRecord;

it("confirms a readable document that is still a draft", () => {
  expect(reviewExitState({ ...base, kind: "FORM_A5", reviewed: {} } as DocumentRecord)).toBe(
    "confirm",
  );
  expect(reviewExitState(oe("AVAILABLE"))).toBe("confirm");
});
it("never confirms a document without readable data", () => {
  expect(reviewExitState({ ...base, kind: "FORM_A5" })).toBe("unavailable");
  expect(reviewExitState({ ...base, kind: "OE" })).toBe("unavailable");
  expect(reviewExitState({ ...base, kind: "OFFER" })).toBe("unavailable");
});
it("holds a table with values that are still unavailable", () => {
  expect(
    reviewExitState({
      ...base,
      kind: "OE",
      ownerEstimate: {
        candidate: {
          rows: [{ id: "r", description: "", material: { state: "UNAVAILABLE" } }],
        },
      },
    } as unknown as DocumentRecord),
  ).toBe("unresolved");
});
it("leaves archived, already confirmed and Bank Data documents alone", () => {
  expect(reviewExitState({ ...oe("AVAILABLE"), removedAt: "2026-11-09" })).toBe("settled");
  expect(reviewExitState({ ...oe("AVAILABLE"), supersededBy: "doc-2" })).toBe("settled");
  expect(reviewExitState({ ...oe("AVAILABLE"), status: "CONFIRMED" })).toBe("settled");
  expect(reviewExitState({ ...base, kind: "HISTORICAL_OE" })).toBe("settled");
});

it("holds a Form A5 with a total more than Rp5 off until its warnings are acknowledged", () => {
  // Invented figures; the print agrees with its one line.
  const amounts = { domestic: "300", foreign: "400", total: "700" };
  const none = { domestic: "0", foreign: "0", total: "0" };
  const values = {
    hpb: "700",
    hpj: "0",
    knb: "5",
    tkdn_barang: "0.5",
    tkdn_jasa: "0",
    komponen_biaya: {
      goods: [{ name: "Material", ...amounts }],
      services: [],
      printed: { goods: amounts, services: none, combined: amounts, offerTotal: "705" },
    },
  };
  const a5 = {
    ...base,
    kind: "FORM_A5",
    revision: 1,
    acknowledged: false,
    candidate: values,
    reviewed: values,
  } as unknown as DocumentRecord;
  const corrected = (domestic: string) =>
    reviewedDocument(a5, {
      ...values,
      komponen_biaya: {
        ...values.komponen_biaya,
        goods: [{ name: "Material", ...amounts, domestic }],
      },
    })!;

  expect(corrected("306").warnings).toContain(
    "Biaya Total Material: tercetak Rp700, hasil hitung Rp706.",
  );
  expect(() => confirmedDocument(corrected("306"), false)).toThrow(
    "Verifikasi seluruh peringatan sebelum konfirmasi.",
  );
  expect(confirmedDocument(corrected("306"), true)).toMatchObject({
    status: "CONFIRMED",
    acknowledged: true,
  });
  expect(corrected("305").warnings).toEqual([]);
  expect(confirmedDocument(corrected("305"), false)).toMatchObject({ status: "CONFIRMED" });
});
