// @vitest-environment node
import { expect, it } from "vitest";
import { syntheticReading } from "../../../../infrastructure/local/fixtures/synthetic/price-sheets";
import { applyOEEdits, parseOEMoney } from "../../domain/owner-estimate";
import type { OESheet } from "../../domain/owner-estimate";
import { oeCellKey, reviewOEDraft, visibleOERows } from "./oe-review-draft";
const sheet = syntheticReading("oe-dermaga") as OESheet;

it("preserves null versus zero and validates Indonesian price input without rounding", () => {
  expect(parseOEMoney("")).toBeNull();
  expect(parseOEMoney("0")).toBe("0");
  expect(parseOEMoney("Rp 1.234.567,89123456789")).toBe("1234567.89123456789");
  expect(() => parseOEMoney("1234.56")).toThrow("titik");
  expect(() => parseOEMoney("-10")).toThrow();
  expect(() => parseOEMoney("NaN")).toThrow();
});
it("keeps the candidate immutable and treats returning to the baseline as clean", () => {
  const before = JSON.stringify(sheet);
  const key = oeCellKey("Rincian OE:r15", "material");
  const changed = reviewOEDraft(sheet, { [key]: "20.000.000" });
  expect(changed.dirty).toBe(true);
  expect(changed.edits[0].value).toBe("20000000");
  expect(reviewOEDraft(sheet, { [key]: "18.560.200,00" }).dirty).toBe(false);
  expect(
    applyOEEdits(sheet, changed.edits).rows.find((row) => row.sourceRow === 77)?.material.value,
  ).toBe("2640720100");
  expect(JSON.stringify(sheet)).toBe(before);
  expect(() => applyOEEdits(sheet, [{ rowId: "unowned", field: "material", value: "1" }])).toThrow(
    "struktur",
  );
});
it("shows all hierarchy rows by default and retains ancestor/subtotal context during search", () => {
  const visible = visibleOERows(sheet.rows, "");
  expect(visible).toEqual(sheet.rows);
  expect(visible.some((row) => row.sourceRow === 23)).toBe(true);
  const search = visibleOERows(sheet.rows, "perancah");
  expect(search.map((row) => row.sourceRow)).toEqual(
    expect.arrayContaining([24, 29, 32, 33, 49, 77]),
  );
});
it("requires explicit resolution of unavailable prices without making an untouched sheet dirty", () => {
  const unresolved = structuredClone(sheet);
  const priced = unresolved.rows.findIndex((row) => row.sourceRow === 15);
  unresolved.rows[priced].material = {
    ...unresolved.rows[priced].material,
    state: "UNAVAILABLE",
    value: null,
  };
  expect(reviewOEDraft(unresolved, {}).dirty).toBe(false);
  expect(reviewOEDraft(unresolved, {}).issues).toHaveLength(1);
  const clear = reviewOEDraft(unresolved, {
    [oeCellKey(unresolved.rows[priced].id, "material")]: "",
  });
  expect(clear.dirty).toBe(true);
  expect(clear.issues).toHaveLength(0);
  expect(clear.edits[0].value).toBeNull();
});
