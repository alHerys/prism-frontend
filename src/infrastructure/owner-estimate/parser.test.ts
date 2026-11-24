import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import JSZip from "jszip";
import { parseOwnerEstimate } from "./parser";
import { decimalLexeme } from "../spreadsheet/ooxml";
import { registry } from "../local/fixtures/registry";
import { syntheticReading } from "../local/fixtures/synthetic/price-sheets";

const FIXTURE = "oe-dermaga";
const file = () =>
  new Uint8Array(readFileSync(`public${registry.find((f) => f.id === FIXTURE)!.path}`)).buffer;
const DETAIL = "xl/worksheets/sheet2.xml";
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";

/** The detail sheet as a DOM, with a setter for the inline text of a cell. */
async function detailSheet() {
  const zip = await JSZip.loadAsync(file());
  const xml = new DOMParser().parseFromString(
    await zip.file(DETAIL)!.async("string"),
    "application/xml",
  );
  const cells = [...xml.getElementsByTagNameNS(MAIN, "c")];
  const text = (address: string, value: string) => {
    const cell = cells.find((cell) => cell.getAttribute("r") === address)!;
    const is = xml.createElementNS(MAIN, "is");
    is.appendChild(xml.createElementNS(MAIN, "t")).textContent = value;
    cell.setAttribute("t", "inlineStr");
    cell.replaceChildren(is);
  };
  const parse = async () => {
    zip.file(DETAIL, new XMLSerializer().serializeToString(xml));
    return parseOwnerEstimate(await zip.generateAsync({ type: "arraybuffer" }));
  };
  return { xml, text, parse };
}

it("reads the synthetic detail sheet without changing unit-price cells", async () => {
  const sheets = await parseOwnerEstimate(file());
  expect(sheets).toHaveLength(1);
  expect(sheets[0]).toEqual(syntheticReading(FIXTURE));
  const rows = sheets[0].rows;
  expect(rows.find((row) => row.sourceRow === 14)?.parentId).toBe("Rincian OE:r13");
  expect(rows.find((row) => row.sourceRow === 12)?.material.state).toBe("BLANK");
  expect(rows.find((row) => row.sourceRow === 76)?.material).toMatchObject({
    state: "VALUE",
    value: "0",
  });
  expect(rows.find((row) => row.sourceRow === 13)?.numberSource).toEqual({
    cell: "A13",
    position: "NO",
  });
});

it("keeps repeated numbers, bullets and a combined total as printed", async () => {
  const { text, parse } = await detailSheet();
  text("A16", "1.1.3");
  text("B14", "-");
  text("I77", "");
  const [{ rows }] = await parse();
  expect(rows.filter((row) => row.number === "1.1.3")).toHaveLength(2);
  expect(rows.find((row) => row.sourceRow === 14)?.bullet).toEqual({ cell: "B14", value: "-" });
  expect(rows.find((row) => row.sourceRow === 77)).toMatchObject({
    kind: "TOTAL",
    scope: "COMBINED",
    combined: { state: "VALUE", value: "1781435700" },
  });
});

it("preserves numbering and bullets by source column rather than numeric depth", async () => {
  const { text, parse } = await detailSheet();
  text("A13", "2.1.3.1");
  text("A20", "A");
  // Numbering in the child column, with the No. column left blank.
  text("A15", "");
  text("B15", "1.2.1");
  text("A17", "");
  text("B17", "2.1.3.1");
  const [sheet] = await parse();
  for (const [sourceRow, number, position, cell] of [
    [13, "2.1.3.1", "NO", "A13"],
    [20, "A", "NO", "A20"],
    [15, "1.2.1", "CHILD", "B15"],
    [17, "2.1.3.1", "CHILD", "B17"],
  ] as const) {
    expect(sheet.rows.find((row) => row.sourceRow === sourceRow)).toMatchObject({
      number,
      numberSource: { position, cell },
    });
  }
  const printed = syntheticReading(FIXTURE)!.rows.find((row) => row.sourceRow === 15)!;
  expect(sheet.rows.find((row) => row.sourceRow === 15)?.description).toBe(printed.description);
  text("B15", "");
  const [unmarked] = await parse();
  expect(unmarked.rows.find((row) => row.sourceRow === 15)?.bullet).toBeUndefined();
  expect(unmarked.rows.find((row) => row.sourceRow === 15)?.number).toBe("");
});

it("keeps cached blanks, unavailable formulas, exact decimals and renamed sheets distinct", async () => {
  const zip = await JSZip.loadAsync(file());
  let xml = await zip.file(DETAIL)!.async("string");
  /** Replaces one cell, written as `<c r="A1" .../>` or `<c r="A1" ...>…</c>`. */
  const replace = (address: string, content: string) => {
    xml = xml.replace(new RegExp(`<c r="${address}"(?:\\s[^>]*?)?(?:/>|>[\\s\\S]*?</c>)`), content);
  };
  replace("I15", '<c r="I15"><f t="shared" si="1"/></c>');
  replace("J13", '<c r="J13" t="str"><f>IF(A1="","",A1)</f><v></v></c>');
  replace("I18", '<c r="I18"><v>1234567890123456.123456789</v></c>');
  zip.file(DETAIL, xml);
  const wb = await zip.file("xl/workbook.xml")!.async("string");
  zip.file("xl/workbook.xml", wb.replace('name="Rincian OE"', 'name="Detail pengadaan"'));
  const [sheet] = await parseOwnerEstimate(await zip.generateAsync({ type: "arraybuffer" }));
  expect(sheet.name).toBe("Detail pengadaan");
  expect(sheet.rows.find((row) => row.sourceRow === 15)?.material.state).toBe("UNAVAILABLE");
  expect(sheet.rows.find((row) => row.sourceRow === 13)?.services.state).toBe("BLANK");
  expect(sheet.rows.find((row) => row.sourceRow === 18)?.material.value).toBe(
    "1234567890123456.123456789",
  );
});

it("reads Satuan under a two-column Volume header, on unnumbered lines too, and leaves out columns the table lacks", async () => {
  const zip = await JSZip.loadAsync(file());
  let xml = await zip.file(DETAIL)!.async("string");
  // Volume and Satuan under one merged "VOLUME" header, and no Harga Satuan header.
  xml = xml
    .replace('<mergeCell ref="E8:E9"/><mergeCell ref="F8:F9"/>', '<mergeCell ref="E8:F9"/>')
    .replace(/<c r="F8"[^>]*><v>\d+<\/v><\/c>/, '<c r="F8"/>')
    .replace(/<c r="G8"[^>]*><v>\d+<\/v><\/c>/, '<c r="G8"/>')
    // A priced line without a number, as some OE list the parts of one item.
    .replace(/<c r="A12"[^>]*><v>\d+<\/v><\/c>/, '<c r="A12"/>');
  zip.file(DETAIL, xml);
  const [sheet] = await parseOwnerEstimate(await zip.generateAsync({ type: "arraybuffer" }));
  const row = sheet.rows.find((row) => row.sourceRow === 12)!;
  expect([row.number, row.kind]).toEqual(["", "NOTE"]);
  expect(row.volume).toEqual({ cell: "E12", state: "VALUE", value: "1" });
  expect(row.unit).toEqual({ cell: "F12", state: "VALUE", value: "ls" });
  expect(row.unitPrice).toBeUndefined();
  expect(row.services.value).toBe("15137500");
});

it("exposes multiple detail sheets for explicit selection and rejects malformed workbooks", async () => {
  const zip = await JSZip.loadAsync(file());
  const wb = await zip.file("xl/workbook.xml")!.async("string");
  const relationships = await zip.file("xl/_rels/workbook.xml.rels")!.async("string");
  zip.file(
    "xl/workbook.xml",
    wb.replace("</sheets>", '<sheet name="Pilihan kedua" sheetId="3" r:id="rIdExtra"/></sheets>'),
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    relationships.replace(
      "</Relationships>",
      '<Relationship Id="rIdExtra" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/></Relationships>',
    ),
  );
  zip.file("xl/worksheets/sheet3.xml", await zip.file(DETAIL)!.async("string"));
  expect(await parseOwnerEstimate(await zip.generateAsync({ type: "arraybuffer" }))).toHaveLength(
    2,
  );
  await expect(parseOwnerEstimate(new Uint8Array([1, 2, 3]).buffer)).rejects.toThrow("XLSX");
  zip.file(DETAIL, '<!DOCTYPE test [<!ENTITY data SYSTEM "file:///private">]><worksheet/>');
  await expect(
    parseOwnerEstimate(await zip.generateAsync({ type: "arraybuffer" })),
  ).rejects.toThrow("XML");
});

it("expands numeric lexemes as exact strings without floating point", () => {
  expect(decimalLexeme("1.234567890123456789E+4")).toBe("12345.67890123456789");
  expect(decimalLexeme("1.2345E-5")).toBe("0.000012345");
  expect(decimalLexeme("-100")).toBeUndefined();
  expect(decimalLexeme("1E100000")).toBeUndefined();
});

it("bounds XML decompression and workbook row counts", async () => {
  const zip = await JSZip.loadAsync(file());
  zip.file("xl/workbook.xml", " ".repeat(51 * 1024 * 1024));
  await expect(
    parseOwnerEstimate(await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" })),
  ).rejects.toThrow("50 MiB");
  const rows = await JSZip.loadAsync(file());
  const xml = await rows.file(DETAIL)!.async("string");
  rows.file(DETAIL, xml.replace('<row r="12"', '<row r="10001"'));
  await expect(
    parseOwnerEstimate(await rows.generateAsync({ type: "arraybuffer" })),
  ).rejects.toThrow("10.000");
});

it("detects separate detail tables in the same sheet, including headers below row 40", async () => {
  const { xml, parse } = await detailSheet();
  const data = xml.getElementsByTagNameNS("*", "sheetData")[0];
  for (const original of [...data.children]) {
    if (Number(original.getAttribute("r")) < 8) continue;
    const row = original.cloneNode(true) as Element;
    row.setAttribute("r", String(Number(row.getAttribute("r")) + 70));
    for (const cell of [...row.children])
      cell.setAttribute(
        "r",
        cell.getAttribute("r")!.replace(/\d+/, (n) => String(Number(n) + 70)),
      );
    data.appendChild(row);
  }
  const merges = xml.getElementsByTagNameNS("*", "mergeCells")[0];
  for (const original of [...merges.children]) {
    const merge = original.cloneNode(true) as Element;
    merge.setAttribute(
      "ref",
      merge.getAttribute("ref")!.replace(/\d+/g, (n) => String(Number(n) + 70)),
    );
    merges.appendChild(merge);
  }
  const sheets = await parse();
  const rows = syntheticReading(FIXTURE)!.rows.length;
  expect(sheets.map((sheet) => sheet.id)).toEqual(["Rincian OE:table8", "Rincian OE:table78"]);
  expect(sheets[0].rows).toHaveLength(rows);
  expect(sheets[1].rows).toHaveLength(rows);
  expect(sheets[1].rows[2].id).toBe("Rincian OE:r82");
  expect(sheets[1].sourceSheet).toBe("Rincian OE");
});

if (process.env.PRISM_OE_REFERENCE)
  it("locally verifies reference structure without altering or copying the source", async () => {
    const path = process.env.PRISM_OE_REFERENCE!;
    const bytes = readFileSync(path);
    const before = createHash("sha256").update(bytes).digest("hex");
    const sheets = await parseOwnerEstimate(new Uint8Array(bytes).buffer);
    const detail = sheets.find((sheet) => sheet.name === "Sheet4")!;
    expect(detail).toBeTruthy();
    expect(detail.rows.find((row) => row.sourceRow === 16)?.parentId).toBe("Sheet4:r15");
    expect(detail.rows.find((row) => row.sourceRow === 105)?.parentId).toBe("Sheet4:r104");
    expect(detail.rows.find((row) => row.sourceRow === 237)?.scope).toBe("COMBINED");
    expect(detail.rows.find((row) => row.sourceRow === 241)?.scope).toBe("NONE");
    expect(detail.rows.find((row) => row.sourceRow === 37)?.numberSource).toEqual({
      cell: "A37",
      position: "NO",
    });
    expect(detail.rows.find((row) => row.sourceRow === 38)?.numberSource).toEqual({
      cell: "B38",
      position: "CHILD",
    });
    expect(detail.rows.find((row) => row.sourceRow === 16)?.bullet).toEqual({
      cell: "B16",
      value: "-",
    });
    expect(detail.rows.length).toBeGreaterThan(200);
    expect(createHash("sha256").update(readFileSync(path)).digest("hex")).toBe(before);
  });

it.each(["history-2024", "history-2025", "history-2026"])(
  "reads the synthetic OE Historis %s like an OE of a Pengadaan",
  async (fixtureId) => {
    const bytes = new Uint8Array(
      readFileSync(`public${registry.find((f) => f.id === fixtureId)!.path}`),
    ).buffer;
    const sheets = await parseOwnerEstimate(bytes);
    expect(sheets).toEqual([syntheticReading(fixtureId)]);
  },
);
