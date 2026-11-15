import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import { expect, it } from "vitest";
import { parseOfferSpreadsheet } from "./offer-parser";
import { spreadsheetIssues } from "../../modules/documents/domain/spreadsheet";
import { registry } from "../local/fixtures/registry";
import { SYNTHETIC_PROCUREMENTS } from "../local/fixtures/synthetic/data";
import { syntheticReading } from "../local/fixtures/synthetic/price-sheets";

const FIXTURE = "bid-tanjung-arus";
const vendor = SYNTHETIC_PROCUREMENTS.flatMap((p) => p.vendors).find(
  (v) => v.offer?.fixtureId === FIXTURE,
)!;
const bytes = () =>
  new Uint8Array(readFileSync(`public${registry.find((f) => f.id === FIXTURE)!.path}`)).buffer;
const DETAIL = "xl/worksheets/sheet2.xml";
/** Replaces one cell of the sheet XML, written as `<c r="A1" .../>` or `<c r="A1" ...>…</c>`. */
const replaceCell = (xml: string, address: string, content: string) =>
  xml.replace(new RegExp(`<c r="${address}"(?:\\s[^>]*?)?(?:/>|>[\\s\\S]*?</c>)`), content);
const text = (address: string, value: string) =>
  `<c r="${address}" t="inlineStr"><is><t>${value}</t></is></c>`;
async function edited(edit: (xml: string) => string) {
  const zip = await JSZip.loadAsync(bytes());
  zip.file(DETAIL, edit(await zip.file(DETAIL)!.async("string")));
  const [table] = await parseOfferSpreadsheet(await zip.generateAsync({ type: "arraybuffer" }));
  return table;
}

it("preserves source styles, blank separators, numbering and totals while excluding signatures", async () => {
  const [table] = await parseOfferSpreadsheet(bytes());
  expect(table).toEqual(syntheticReading(FIXTURE));
  expect(table.headerBackground).toBe("#bdd7ee");
  expect(table.rows).toHaveLength(264);
  expect(table.rows.find((r) => r.sourceRow === 264)?.kind).toBe("EMPTY");
  expect(table.rows.find((r) => r.sourceRow === 10)?.appearance).toMatchObject({
    background: "#d9d9d9",
    bold: true,
  });
  expect(table.rows.find((r) => r.sourceRow === 38)?.appearance?.background).toBe("#ffff00");
  expect(table.rows.find((r) => r.sourceRow === 12)?.numberSource).toEqual({
    cell: "A12",
    position: "NO",
  });
  expect(table.rows.find((r) => r.sourceRow === 260)?.services).toMatchObject({
    state: "VALUE",
    value: "0",
    format: { zeroAsDash: true, decimalPlaces: 0 },
  });
  expect(table.rows.find((r) => r.sourceRow === 263)).toMatchObject({
    kind: "TOTAL",
    scope: "SPLIT",
  });
  // The signature block prints beside the table, outside Uraian Pekerjaan.
  expect(table.rows.at(-1)?.sourceRow).toBe(273);
  expect(table.rows.some((r) => r.description.includes(vendor.signer))).toBe(false);
  expect(spreadsheetIssues(table)).toEqual([]);
});

it("keeps underline, numbering in the child column, bullets and a combined total", async () => {
  const table = await edited((xml) => {
    // Style 13 is the bold, underlined font of the signer's name.
    xml = xml.replace(/<c r="D12" s="\d+"/, '<c r="D12" s="13"');
    xml = replaceCell(xml, "A15", '<c r="A15"/>');
    xml = replaceCell(xml, "B15", text("B15", "1.1.3"));
    xml = replaceCell(xml, "B14", text("B14", "-"));
    return replaceCell(xml, "I263", '<c r="I263"/>');
  });
  expect(table.rows.find((r) => r.sourceRow === 12)?.appearance).toMatchObject({
    bold: true,
    underline: true,
  });
  expect(table.rows.find((r) => r.sourceRow === 15)).toMatchObject({
    number: "1.1.3",
    numberSource: { cell: "B15", position: "CHILD" },
  });
  expect(table.rows.find((r) => r.sourceRow === 14)?.bullet).toEqual({ cell: "B14", value: "-" });
  expect(table.rows.find((r) => r.sourceRow === 263)).toMatchObject({
    scope: "COMBINED",
    combined: { state: "VALUE", value: "2156541000" },
  });
});

it("keeps exact decimals, formula-empty and unavailable caches distinct", async () => {
  const table = await edited((xml) => {
    xml = replaceCell(xml, "I13", '<c r="I13"><v>1234567890123456.123456789</v></c>');
    xml = replaceCell(xml, "J12", '<c r="J12" t="str"><f>IF(A1="","",A1)</f><v></v></c>');
    return replaceCell(xml, "J16", '<c r="J16"><f>SUM(A1:A2)</f></c>');
  });
  expect(table.rows.find((r) => r.sourceRow === 13)?.material.value).toBe(
    "1234567890123456.123456789",
  );
  expect(table.rows.find((r) => r.sourceRow === 12)?.services.state).toBe("BLANK");
  expect(table.rows.find((r) => r.sourceRow === 16)?.services.state).toBe("UNAVAILABLE");
});

it("offers multiple actual detail sheets and rejects corrupt input without a demo fallback", async () => {
  const zip = await JSZip.loadAsync(bytes());
  const wb = await zip.file("xl/workbook.xml")!.async("string");
  const rel = await zip.file("xl/_rels/workbook.xml.rels")!.async("string");
  zip.file(
    "xl/workbook.xml",
    wb.replace("</sheets>", '<sheet name="Pilihan kedua" sheetId="3" r:id="rIdExtra"/></sheets>'),
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    rel.replace(
      "</Relationships>",
      '<Relationship Id="rIdExtra" Target="worksheets/sheet3.xml"/></Relationships>',
    ),
  );
  zip.file("xl/worksheets/sheet3.xml", await zip.file(DETAIL)!.async("string"));
  expect(
    await parseOfferSpreadsheet(await zip.generateAsync({ type: "arraybuffer" })),
  ).toHaveLength(2);
  await expect(parseOfferSpreadsheet(new Uint8Array([1, 2]).buffer)).rejects.toThrow("XLSX");
  for (const path of [DETAIL, "xl/worksheets/sheet3.xml"]) {
    zip.file(path, replaceCell(await zip.file(path)!.async("string"), "A8", text("A8", "KODE")));
  }
  await expect(
    parseOfferSpreadsheet(await zip.generateAsync({ type: "arraybuffer" })),
  ).rejects.toThrow("Tabel detail penawaran");
});

if (process.env.PRISM_OFFER_REFERENCE)
  it("locally verifies reference layout and source integrity without copying contents", async () => {
    const path = process.env.PRISM_OFFER_REFERENCE!;
    const before = readFileSync(path);
    const hash = createHash("sha256").update(before).digest("hex");
    const [table] = await parseOfferSpreadsheet(new Uint8Array(before).buffer);
    expect(table.name).toBe("BOQ Nego");
    expect(table.headerBackground).toBe("#96dcf8");
    expect(table.rows.find((r) => r.sourceRow === 35)?.appearance?.background).toBe("#c2f1c8");
    expect(table.rows[0].sourceRow).toBe(11);
    expect(table.rows.at(-1)?.sourceRow).toBe(235);
    expect(table.rows).toHaveLength(225);
    expect(table.rows.find((r) => r.sourceRow === 36)?.numberSource?.position).toBe("CHILD");
    expect(table.rows.find((r) => r.sourceRow === 33)?.appearance?.background).toBe("#ffff00");
    expect(table.rows.find((r) => r.sourceRow === 231)?.scope).toBe("COMBINED");
    expect(createHash("sha256").update(readFileSync(path)).digest("hex")).toBe(hash);
  });
