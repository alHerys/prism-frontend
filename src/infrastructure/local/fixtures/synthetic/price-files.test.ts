import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import entries from "../file-registry.json";
import { registry } from "../registry";
import { parseOwnerEstimate } from "../../../owner-estimate/parser";
import { parseOfferSpreadsheet } from "../../../spreadsheet/offer-parser";
import { elements, openOOXML, readCells } from "../../../spreadsheet/ooxml";
import type { SpreadsheetRow } from "../../../../modules/documents/domain/spreadsheet";
import { OWNER_NAME } from "./data";
import {
  COLUMNS,
  SHEETS,
  detailRows,
  offerRegistryRows,
  oeRegistryRows,
  priceRegistryEntry,
  syntheticPairs,
  syntheticPriceFiles,
  terbilang,
} from "./price-files";
import type { PriceFile } from "./price-files";
import { renderOfferXlsx, renderOwnerEstimateXlsx } from "./price-xlsx";
import { syntheticReading } from "./price-sheets";
import type { UnitPrices } from "./works";

const files = syntheticPriceFiles();
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
// Read from the project root: the jsdom environment gives no file URL for this module.
const onDisk = (file: PriceFile) =>
  new Uint8Array(readFileSync(`public/files/${(file.offer ?? file.oe).fileName}`));
const render = (file: PriceFile) =>
  file.vendor
    ? renderOfferXlsx(file.procurement, file.vendor)
    : renderOwnerEstimateXlsx(file.procurement);
const parse = (file: PriceFile) =>
  (file.offer ? parseOfferSpreadsheet : parseOwnerEstimate)(onDisk(file).slice().buffer);
const prices = (file: PriceFile, number: string): UnitPrices =>
  file.offer
    ? file.offer.prices[number]
    : (
        file.oe.lines.find((line) => line.kind === "item" && line.number === number) as {
          price: UnitPrices;
        }
      ).price;

/** Cells of one sheet, read with the app's own OOXML reader. */
async function sheetCells(bytes: Uint8Array, name: string) {
  const archive = await openOOXML(bytes.slice().buffer);
  const workbook = (await archive.read("xl/workbook.xml"))!;
  const relations = (await archive.read("xl/_rels/workbook.xml.rels"))!;
  const strings = await archive.read("xl/sharedStrings.xml", true);
  const shared = strings
    ? elements(strings, "si").map((si) =>
        elements(si, "t")
          .map((t) => t.textContent ?? "")
          .join(""),
      )
    : [];
  const sheet = elements(workbook, "sheet").find((s) => s.getAttribute("name") === name)!;
  const id = sheet.getAttributeNS(
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "id",
  );
  const target = elements(relations, "Relationship")
    .find((r) => r.getAttribute("Id") === id)!
    .getAttribute("Target")!;
  const rows = readCells((await archive.read(`xl/${target.replace(/^\/?xl\//, "")}`))!, shared);
  return (address: string) => {
    const row = Number(address.replace(/\D/g, ""));
    return rows.get(row)?.find((cell) => cell.address === address);
  };
}

/** The Bab of a parsed row: its outermost parent. */
function babOf(rows: SpreadsheetRow[], row: SpreadsheetRow) {
  let current = row;
  while (current.parentId) current = rows.find((r) => r.id === current.parentId)!;
  return current.number;
}
const ROMAN = ["I", "II", "III", "IV"];

describe("synthetic OE and Penawaran workbooks", () => {
  it("are one OE and a Penawaran per Vendor for Pengadaan 1 and Pengadaan 5", () => {
    expect(files.map((file) => [file.procurement.id, (file.offer ?? file.oe).fileName])).toEqual([
      ["proc-pipa-penyalur", "OE-Penggantian-Pipa-Penyalur.xlsx"],
      ["proc-pipa-penyalur", "Penawaran-Tanjung-Arus-Pipindo.xlsx"],
      ["proc-pipa-penyalur", "Penawaran-Selat-Baruna-Konstruksi.xlsx"],
      ["proc-pipa-penyalur", "Penawaran-Lintang-Pesisir-Mekanikal.xlsx"],
      ["proc-pipa-penyalur", "Penawaran-Bumi-Kenanga-Rekayasa.xlsx"],
      ["proc-dermaga", "OE-Perbaikan-Dermaga.xlsx"],
      ["proc-dermaga", "Penawaran-Karang-Bahari-Wiratama.xlsx"],
      ["proc-dermaga", "Penawaran-Lumut-Samudra-Catindo.xlsx"],
    ]);
    const lines = files[0].oe.lines;
    const table = detailRows(lines);
    // About 250–300 printed lines in Bab I–IV.
    expect(table.length).toBeGreaterThanOrEqual(250);
    expect(table.length).toBeLessThanOrEqual(300);
    expect(lines.filter((line) => line.kind === "bab").map((line) => line.number)).toEqual(ROMAN);
    for (const kind of ["group", "item", "note"])
      expect(lines.some((line) => line.kind === kind)).toBe(true);
    // Pengadaan 5 has a smaller OE in the same layout.
    const jetty = files.find((file) => file.procurement.id === "proc-dermaga")!.oe.lines;
    expect(jetty.filter((line) => line.kind === "bab").map((line) => line.number)).toEqual(ROMAN);
    for (const kind of ["group", "item", "note"])
      expect(jetty.some((line) => line.kind === kind)).toBe(true);
  });

  it("registers each workbook with the SHA-256 of its file", () => {
    for (const file of files) {
      const { fixtureId } = file.offer ?? file.oe;
      expect(entries.find((entry) => entry.id === fixtureId)).toEqual({
        ...priceRegistryEntry(file),
        sha256: sha256(onDisk(file)),
      });
    }
  });

  it("writes the same bytes again from unchanged data", async () => {
    for (const file of files) {
      const first = await render(file);
      expect(sha256(await render(file))).toBe(sha256(first));
      expect(sha256(first)).toBe(sha256(onDisk(file)));
    }
  });

  it("are read by the app with the rows, Bab, volume and prices of the data module", async () => {
    for (const file of files) {
      const sheets = await parse(file);
      const detail = file.offer ? SHEETS.offer.detail : SHEETS.oe.detail;
      // The Rekapitulasi has no Volume or Harga Satuan, so only the detail table is read.
      expect(sheets.map((sheet) => sheet.name)).toEqual([detail]);
      // Exactly the reading prepared from the data module for the seed and the registry.
      expect(sheets).toEqual([syntheticReading((file.offer ?? file.oe).fixtureId)]);
      const rows = sheets[0].rows;
      const cell = await sheetCells(onDisk(file), detail);
      const at = (row: number) => rows.find((r) => r.sourceRow === row)!;
      let babTotals = { material: 0, services: 0 };
      for (const entry of detailRows(file.oe.lines)) {
        const read = at(entry.row);
        if (entry.kind === "subtotal") {
          expect(read).toMatchObject({
            kind: "SUBTOTAL",
            description: `SUBTOTAL BAB ${entry.bab}`,
          });
          expect([read.material.value, read.services.value]).toEqual([
            String(babTotals.material),
            String(babTotals.services),
          ]);
          babTotals = { material: 0, services: 0 };
          continue;
        }
        if (entry.kind === "total") {
          expect(read.kind).toBe("TOTAL");
          continue;
        }
        const { line } = entry;
        switch (line.kind) {
          case "bab":
            expect(read).toMatchObject({ kind: "CATEGORY", level: 0, number: line.number });
            expect(read.description).toBe(line.description);
            break;
          case "group":
            expect(read).toMatchObject({ level: 1, number: line.number });
            expect(read.description).toBe(line.description);
            expect(babOf(rows, read)).toBe(ROMAN[Number(line.number.split(".")[0]) - 1]);
            break;
          case "note":
            expect(read).toMatchObject({ kind: "NOTE", level: 3, number: "" });
            expect(read.description).toBe(line.description);
            expect([read.material.state, read.services.state]).toEqual(["BLANK", "BLANK"]);
            break;
          case "item": {
            expect(read).toMatchObject({ kind: "ITEM", level: 2, number: line.number });
            expect(read.description).toBe(line.description);
            expect(babOf(rows, read)).toBe(ROMAN[Number(line.number.split(".")[0]) - 1]);
            expect(cell(`${COLUMNS.volume}${entry.row}`)?.raw).toBe(String(line.volume));
            expect(cell(`${COLUMNS.unit}${entry.row}`)?.text).toBe(line.unit);
            const price = prices(file, line.number);
            for (const [side, priceColumn, amount] of [
              ["material", COLUMNS.priceMaterial, read.material],
              ["services", COLUMNS.priceServices, read.services],
            ] as const) {
              const value = price[side];
              // A Komponen Item the line does not have stays blank; a valid Rp0 is a value.
              expect(cell(`${priceColumn}${entry.row}`)?.raw).toBe(
                value === undefined ? undefined : String(value),
              );
              expect(amount.state).toBe(value === undefined ? "BLANK" : "VALUE");
              expect(amount.formula).toBe(
                value === undefined
                  ? undefined
                  : `${COLUMNS.volume}${entry.row}*${priceColumn}${entry.row}`,
              );
              if (value === undefined) continue;
              expect(amount.value).toBe(String(line.volume * value));
              babTotals[side] += line.volume * value;
            }
            break;
          }
        }
      }
    }
  });

  it("registers each Komponen Item at the cell that prints its Harga Satuan", async () => {
    for (const file of files) {
      const rows = file.offer ? offerRegistryRows(file.oe, file.offer) : oeRegistryRows(file.oe);
      const registered = registry.find((entry) => entry.id === (file.offer ?? file.oe).fixtureId)!;
      expect(registered.rows).toEqual(rows);
      const cell = await sheetCells(
        onDisk(file),
        file.offer ? SHEETS.offer.detail : SHEETS.oe.detail,
      );
      for (const row of rows.filter((r) => !r.group)) {
        const [, address] = row.source!.split(" · ");
        expect(cell(address)?.raw).toBe(file.offer ? row.offer : row.oe);
      }
    }
  });

  it("pairs every Komponen Item of a Penawaran with the OE's by Item number", () => {
    for (const file of files.filter((f) => f.offer)) {
      const oe = oeRegistryRows(file.oe).filter((row) => !row.group);
      const pairs = syntheticPairs(file.offer!.fixtureId)!;
      expect(pairs.map((pair) => pair.id)).toEqual(oe.map((row) => row.id));
      for (const pair of pairs) {
        const [number, side] = pair.id.split("-");
        const line = oe.find((row) => row.id === pair.id)!;
        expect(line.number).toBe(number);
        expect(pair).toMatchObject({
          description: line.description,
          category: side === "M" ? "MATERIAL" : "SERVICE",
          unit: line.unit,
          oe: line.oe,
          offer: String(file.offer!.prices[number][side === "M" ? "material" : "services"]),
          matched: true,
        });
      }
    }
  });

  it("print the neutral owner, an invented unit kerja and no percentile line", async () => {
    for (const file of files) {
      const zip = await JSZip.loadAsync(onDisk(file));
      const text = (
        await Promise.all(Object.values(zip.files).map((entry) => entry.async("string")))
      ).join(" ");
      if (!file.offer) {
        expect(text).toContain(OWNER_NAME);
        expect(text).toContain(file.oe.workUnit);
        expect(text).toContain("OWNER ESTIMATE (OE)");
        expect(text).toContain("KEUNTUNGAN &amp; RESIKO");
        expect(text).toContain("Dibuat oleh,");
        expect(text).toContain("Diperiksa oleh,");
      } else {
        expect(text).toContain("BILL OF QUANTITY (BoQ)");
        expect(text).toContain(file.vendor!.name);
        expect(text).toContain(file.vendor!.signer);
        expect(text).toContain(file.vendor!.address[0]);
        expect(text).toContain("Direktur");
      }
      for (const forbidden of [
        /persentil/i,
        /percentile/i,
        /\bP80\b/,
        /pertamina/i,
        /patra niaga/i,
      ])
        expect(text).not.toMatch(forbidden);
    }
  });

  it("spells the rounded total in words", () => {
    expect(terbilang(6_741_945_000)).toBe(
      "Enam Miliar Tujuh Ratus Empat Puluh Satu Juta Sembilan Ratus Empat Puluh Lima Ribu Rupiah",
    );
    expect(terbilang(1_011_000)).toBe("Satu Juta Sebelas Ribu Rupiah");
    expect(terbilang(115_000)).toBe("Seratus Lima Belas Ribu Rupiah");
  });
});
