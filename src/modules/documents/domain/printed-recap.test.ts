// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readPrintedRecap } from "./printed-recap";
import type { SpreadsheetAmount, SpreadsheetRow, SpreadsheetSheet } from "./spreadsheet";

const amount = (value: string | null, state: SpreadsheetAmount["state"] = "VALUE") => ({
  state: value === null && state === "VALUE" ? ("BLANK" as const) : state,
  value,
  cell: "F1",
});

let next = 0;
/** A footer line whose figure sits in the merged Jumlah column, as most recap chains print it. */
const total = (description: string, combined: string | null): SpreadsheetRow => ({
  id: `r${++next}`,
  sourceRow: next,
  level: 0,
  number: "",
  description,
  descriptionCells: [],
  kind: "TOTAL",
  scope: "COMBINED",
  material: amount(null),
  services: amount(combined),
  combined: amount(combined),
});
/** A line with Material and Jasa figures and no merged Jumlah. */
const split = (description: string, material: string | null, services: string | null) => ({
  ...total(description, null),
  scope: "SPLIT" as const,
  material: amount(material),
  services: amount(services),
  combined: undefined,
});
const item = (description: string) => ({
  ...split(description, "100", "50"),
  kind: "ITEM" as const,
  number: "1",
});
const sheet = (...rows: SpreadsheetRow[]): SpreadsheetSheet => ({
  id: "s",
  name: "RAB",
  rows,
  warnings: [],
});

/** The chain printed below the table of an OE or Rincian Penawaran. */
const chain = () => [
  item("Pekerjaan pondasi"),
  total("TOTAL SUB JUMLAH I-IV", "1000"),
  total("TOTAL SUB JUMLAH", "1100.5"),
  total("KEUNTUNGAN & RESIKO*", "110.05"),
  total("TOTAL + KEUNTUNGAN & RESIKO", "1210.55"),
  total("PEMBULATAN", "1210"),
];

describe("printed recap of an OE or Rincian Penawaran", () => {
  it("reads Prime Cost, Total + K&R and Pembulatan exactly as printed", () => {
    expect(readPrintedRecap(sheet(...chain()))).toEqual({
      primeCost: "1100.5",
      totalWithMargin: "1210.55",
      rounded: "1210",
    });
  });

  it("reads labels with asterisks, colons, double spaces, dots and lower case", () => {
    expect(
      readPrintedRecap(
        sheet(
          total("Total  Sub Jumlah :", "900"),
          total("k & r", "90"),
          total("total + k&r*", "990"),
          total("Pembulatan.", "1000"),
        ),
      ),
    ).toEqual({ primeCost: "900", totalWithMargin: "990", rounded: "1000" });
  });

  it("takes TOTAL SUB JUMLAH, not TOTAL SUB JUMLAH I-IV, even when I-IV sits right above K&R", () => {
    expect(
      readPrintedRecap(
        sheet(
          total("TOTAL SUB JUMLAH", "1100.5"),
          total("TOTAL SUB JUMLAH I-IV", "1000"),
          total("KEUNTUNGAN & RESIKO", "110"),
        ),
      ).primeCost,
    ).toBe("1100.5");
  });

  it("takes the total right above K&R when no line reads TOTAL SUB JUMLAH", () => {
    expect(
      readPrintedRecap(
        sheet(
          item("Pekerjaan"),
          total("JUMLAH", "500"),
          total("KEUNTUNGAN DAN RESIKO", "50"),
          total("TOTAL + KEUNTUNGAN", "550"),
        ),
      ),
    ).toEqual({ primeCost: "500", totalWithMargin: "550" });
    // Only when the line right above K&R is a total.
    expect(
      readPrintedRecap(sheet(total("JUMLAH", "500"), item("Catatan"), total("KEUNTUNGAN", "50")))
        .primeCost,
    ).toBeUndefined();
  });

  it("leaves every figure empty when the sheet prints no recap chain", () => {
    expect(readPrintedRecap(sheet(item("Pekerjaan"), total("TOTAL", "150")))).toEqual({});
  });

  it("leaves a role empty when two of its lines print different figures", () => {
    expect(
      readPrintedRecap(sheet(...chain(), total("PEMBULATAN", "1300"))).rounded,
    ).toBeUndefined();
    // The same figure printed twice counts once.
    expect(readPrintedRecap(sheet(...chain(), total("Pembulatan", "1210.00"))).rounded).toBe(
      "1210",
    );
  });

  it("adds Material and Jasa when the line has no merged Jumlah", () => {
    expect(
      readPrintedRecap(
        sheet(split("TOTAL SUB JUMLAH", "600.25", "400.5"), split("PEMBULATAN", null, "1000")),
      ),
    ).toEqual({ primeCost: "1000.75", rounded: "1000" });
  });

  it("leaves unreadable, missing, zero and negative figures empty", () => {
    const unreadable = total("TOTAL SUB JUMLAH", null);
    unreadable.combined = amount(null, "UNAVAILABLE");
    unreadable.services = unreadable.combined;
    expect(
      readPrintedRecap(
        sheet(
          unreadable,
          total("KEUNTUNGAN", "0"),
          total("TOTAL + K&R", "-5"),
          total("PEMBULATAN", "1.000,00"),
        ),
      ),
    ).toEqual({});
    // A merged Jumlah that cannot be read falls back to the Material and Jasa it holds.
    expect(
      readPrintedRecap(sheet({ ...split("PEMBULATAN", "1", "2"), combined: amount("abc") })),
    ).toEqual({ rounded: "3" });
  });

  it("never throws on an empty table, rows without a label or a malformed sheet", () => {
    expect(readPrintedRecap(sheet())).toEqual({});
    expect(readPrintedRecap(sheet({ ...total("", "5") }, total("PEMBULATAN", "7")))).toEqual({
      rounded: "7",
    });
    const odd = [
      undefined,
      null,
      {},
      { rows: null },
      { rows: [null, 3, { description: 5 }, { description: "PEMBULATAN", combined: "9" }] },
    ];
    for (const value of odd)
      expect(readPrintedRecap(value as unknown as SpreadsheetSheet)).toEqual({});
  });
});
