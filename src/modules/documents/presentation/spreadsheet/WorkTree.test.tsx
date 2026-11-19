import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { syntheticReading } from "../../../../infrastructure/local/fixtures/synthetic/price-sheets";
import type { SpreadsheetRow } from "../../domain/spreadsheet";
import { WorkTree } from "./WorkTree";

afterEach(cleanup);

const oe = () => syntheticReading("oe-dermaga")!;

const item = (name: RegExp) => screen.getByRole("treeitem", { name });
const rowOf = (name: RegExp) => within(item(name).closest("li")!);
const open = (name: RegExp) => fireEvent.click(item(name));

it("builds Kelompok Pekerjaan and Item Pekerjaan from the OE rows, Bab open at first", () => {
  render(<WorkTree sheet={oe()} />);
  expect(item(/^I PEKERJAAN PERSIAPAN$/)).toHaveAttribute("aria-expanded", "true");
  expect(rowOf(/^I PEKERJAAN PERSIAPAN$/).getAllByText("9 item")[0]).toBeInTheDocument();
  expect(item(/^1\.1 Administrasi dan Keselamatan Kerja$/)).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  expect(rowOf(/^1\.1 Administrasi/).getByText("4 item")).toBeInTheDocument();
  expect(screen.queryByRole("treeitem", { name: /^1\.1\.3 / })).not.toBeInTheDocument();
  expect(screen.queryByText(/SUBTOTAL|^TOTAL$/)).not.toBeInTheDocument();

  // An Item Pekerjaan shows its Satuan, Volume and Harga Satuan, not its Jumlah Harga.
  open(/^1\.2 Mobilisasi dan Fasilitas/);
  const ponton = rowOf(/^1\.2\.3 Sewa ponton/);
  for (const text of ["hari", "45", "—", "Rp6.107.900"])
    expect(ponton.getByText(text)).toBeInTheDocument();
  expect(ponton.queryByText("Rp274.855.500")).not.toBeInTheDocument();

  // A Keterangan Pekerjaan sits under its Item Pekerjaan, shown when that item opens.
  open(/^1\.1 Administrasi/);
  expect(screen.queryByText(/^Hasil survei diserahkan/)).not.toBeInTheDocument();
  open(/^1\.1\.2 Survei kondisi awal/);
  expect(rowOf(/^1\.1\.2 Survei/).getByText(/^Hasil survei diserahkan/)).toBeInTheDocument();
});

it("treats priced lines without a number as Item Pekerjaan of the numbered line above", () => {
  // 1.1.2 lists its work as two unnumbered priced lines, and keeps its Keterangan.
  const sheet = oe();
  const parent = sheet.rows.find((row) => row.number === "1.1.2")!;
  const BLANK = { state: "BLANK" as const, value: null };
  const rows = sheet.rows.map((row) =>
    row === parent
      ? {
          ...row,
          material: { ...row.material, ...BLANK },
          services: { ...row.services, ...BLANK },
          unit: { ...row.unit!, ...BLANK },
          volume: { ...row.volume!, ...BLANK },
          unitPrice: {
            material: { ...row.unitPrice!.material, ...BLANK },
            services: { ...row.unitPrice!.services, ...BLANK },
          },
        }
      : row.number === "1.1.3" || row.number === "1.1.4"
        ? {
            ...row,
            number: "",
            numberSource: undefined,
            kind: "NOTE" as const,
            parentId: parent.id,
          }
        : row,
  );
  // Terbilang prints words in the Jasa column; it is not a priced line.
  const words = {
    ...rows.at(-1)!,
    id: "terbilang",
    sourceRow: 999,
    kind: "NOTE" as const,
    scope: "NONE" as const,
    number: "",
    description: "TERBILANG : dua miliar rupiah",
    services: { ...rows.at(-1)!.services, state: "UNAVAILABLE" as const, value: null },
  };
  render(<WorkTree sheet={{ ...sheet, rows: [...rows, words] }} />);
  expect(screen.queryByText(/TERBILANG/)).not.toBeInTheDocument();
  expect(rowOf(/^1\.1 Administrasi/).getAllByText("3 item")[0]).toBeInTheDocument();
  open(/^1\.1 Administrasi/);
  const survey = rowOf(/^1\.1\.2 Survei kondisi awal/);
  expect(survey.getAllByText("2 item")[0]).toBeInTheDocument();
  expect(screen.queryByText(/tidak terbaca/)).not.toBeInTheDocument();
  open(/^1\.1\.2 Survei kondisi awal/);
  expect(survey.getByText(/^Hasil survei diserahkan/)).toBeInTheDocument();
  const rambu = rowOf(/^Rambu keselamatan/);
  for (const text of ["ls", "Rp18.560.200", "Rp4.218.500"])
    expect(rambu.getByText(text)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Semua 44" })).toBeInTheDocument();
});

it("folds one Kelompok, or every one at once", () => {
  render(<WorkTree sheet={oe()} />);
  open(/^I PEKERJAAN PERSIAPAN$/);
  expect(screen.queryByRole("treeitem", { name: /^1\.1 Administrasi/ })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Buka semua" }));
  expect(item(/^1\.1\.3 Rambu keselamatan/)).toBeInTheDocument();
  expect(screen.getByText(/^Hasil survei diserahkan/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Buka semua" })).toBeDisabled();

  fireEvent.click(screen.getByRole("button", { name: "Ciutkan semua" }));
  expect(screen.queryByRole("treeitem", { name: /^1\.1 Administrasi/ })).not.toBeInTheDocument();
  expect(item(/^IV PEKERJAAN PENGUJIAN/)).toHaveAttribute("aria-expanded", "false");
  expect(screen.getByRole("button", { name: "Ciutkan semua" })).toBeDisabled();
});

const search = (text: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: "Cari item" }), {
    target: { value: text },
  });

it("searches by nomor or uraian and opens the Kelompok that hold a match", () => {
  render(<WorkTree sheet={oe()} />);
  search("2.2.3");
  expect(item(/^2\.2\.3 Pengecoran ulang lantai/)).toBeInTheDocument();
  expect(item(/^2\.2 Perbaikan Beton$/)).toHaveAttribute("aria-expanded", "true");
  expect(screen.queryByRole("treeitem", { name: /^2\.2\.1 / })).not.toBeInTheDocument();
  expect(screen.queryByRole("treeitem", { name: /^I PEKERJAAN/ })).not.toBeInTheDocument();

  search("FENDER");
  expect(screen.getAllByRole("treeitem", { name: /^\d+\.\d+\.\d+ / })).toHaveLength(3);

  // A Kelompok whose own title matches keeps everything under it.
  search("perbaikan beton");
  expect(rowOf(/^2\.2 Perbaikan Beton$/).getByText("5 item")).toBeInTheDocument();
  expect(item(/^2\.2\.5 Pelapisan pelindung beton/)).toBeInTheDocument();

  search("tidak ada di sheet");
  expect(screen.queryByRole("tree")).not.toBeInTheDocument();
  expect(screen.getByText("Tidak ada item yang cocok.")).toBeInTheDocument();
});

const UNREAD = { state: "UNAVAILABLE" as const, value: null };
/** The synthetic OE with four Item Pekerjaan that have a value the reader could not read. */
const unread = () => {
  const sheet = oe();
  const change: Record<string, (row: SpreadsheetRow) => SpreadsheetRow> = {
    "1.2.3": (row) => ({
      ...row,
      unitPrice: { ...row.unitPrice!, services: { ...row.unitPrice!.services, ...UNREAD } },
    }),
    "2.3.5": (row) => ({ ...row, unit: { ...row.unit!, state: "BLANK", value: null } }),
    "3.1.2": (row) => ({ ...row, services: { ...row.services, ...UNREAD } }),
    "3.2.2": (row) => ({ ...row, description: "", descriptionUnavailable: true }),
  };
  return { ...sheet, rows: sheet.rows.map((row) => change[row.number]?.(row) ?? row) };
};

it("labels what could not be read and narrows to the rows that need a check", () => {
  render(<WorkTree sheet={unread()} />);
  expect(rowOf(/^1\.2 Mobilisasi dan Fasilitas/).getByText("5 item · 1 perlu dicek")).toBeVisible();
  expect(rowOf(/^1\.1 Administrasi/).getByText("4 item")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Perlu dicek 4" }));
  expect(screen.getByRole("button", { name: "Perlu dicek 4" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getAllByRole("treeitem", { name: /^\d+\.\d+\.\d+/ })).toHaveLength(4);
  const ponton = rowOf(/^1\.2\.3 Sewa ponton/);
  expect(ponton.getByText("Harga Jasa tidak terbaca")).toBeVisible();
  // Sewa ponton has no Material, so no Material price is missing.
  expect(ponton.queryByText(/Material/)).not.toBeInTheDocument();
  expect(rowOf(/^2\.3\.5 Anoda korban/).getByText("Satuan tidak terbaca")).toBeVisible();
  expect(
    rowOf(/^3\.1\.2 Sand blasting/).getByText("Jumlah Harga Jasa tidak terbaca"),
  ).toBeVisible();
  expect(rowOf(/^3\.2\.2$/).getByText("Uraian tidak terbaca")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Semua 45" }));
  expect(screen.getAllByRole("treeitem", { name: /^I/ }).length).toBeGreaterThan(0);
  expect(screen.getByRole("treeitem", { name: /^1\.1 Administrasi/ })).toBeInTheDocument();
});

it("narrows to Item Pekerjaan with a Material or a Jasa price", () => {
  render(<WorkTree sheet={oe()} />);
  const items = () => screen.getAllByRole("treeitem", { name: /^\d+\.\d+\.\d+( |$)/ });

  fireEvent.click(screen.getByRole("button", { name: "Material" }));
  expect(items()).toHaveLength(23);
  expect(rowOf(/^1\.1 Administrasi/).getByText("1 item")).toBeVisible();
  expect(item(/^1\.1\.3 Rambu keselamatan/)).toBeInTheDocument();
  expect(screen.queryByRole("treeitem", { name: /^IV / })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Jasa" }));
  expect(items()).toHaveLength(43);
  expect(screen.queryByRole("treeitem", { name: /^2\.3\.5 / })).not.toBeInTheDocument();

  // Both filters together: Material rows that need a check.
  cleanup();
  render(<WorkTree sheet={unread()} />);
  fireEvent.click(screen.getByRole("button", { name: "Perlu dicek 4" }));
  fireEvent.click(screen.getByRole("button", { name: "Material" }));
  expect(items()).toHaveLength(3);
  expect(screen.queryByRole("treeitem", { name: /^1\.2\.3 / })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Material & Jasa" }));
  expect(items()).toHaveLength(4);
});

it("reads a synthetic Rincian Penawaran the same way, without its signature lines", () => {
  render(<WorkTree sheet={syntheticReading("bid-karang-bahari")!} />);
  expect(screen.getAllByRole("treeitem", { name: /^[IV]+ / })).toHaveLength(4);
  expect(screen.getByRole("button", { name: "Semua 45" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Buka semua" }));
  const ponton = rowOf(/^1\.2\.3 Sewa ponton/);
  for (const text of ["hari", "45", "Rp6.227.000"]) expect(ponton.getByText(text)).toBeVisible();
  expect(screen.getAllByRole("treeitem").every((node) => node.textContent!.trim())).toBe(true);
});

it("still folds inside a search result, and clearing the search restores the earlier folds", () => {
  render(<WorkTree sheet={oe()} />);
  search("beton");
  expect(item(/^2\.2 Perbaikan Beton$/)).toHaveAttribute("aria-expanded", "true");
  open(/^2\.2 Perbaikan Beton$/);
  expect(item(/^2\.2 Perbaikan Beton$/)).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("treeitem", { name: /^2\.2\.1 / })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Ciutkan semua" }));
  expect(item(/^II PEKERJAAN PERBAIKAN/)).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(screen.getByRole("button", { name: "Buka semua" }));
  expect(item(/^2\.2\.1 Perbaikan retak beton/)).toBeInTheDocument();

  search("");
  expect(item(/^II PEKERJAAN PERBAIKAN/)).toHaveAttribute("aria-expanded", "true");
  expect(item(/^2\.2 Perbaikan Beton$/)).toHaveAttribute("aria-expanded", "false");
});

it("starts again with its Bab open when it is given another sheet", () => {
  const { rerender } = render(<WorkTree sheet={oe()} />);
  fireEvent.click(screen.getByRole("button", { name: "Ciutkan semua" }));
  search("beton");
  rerender(<WorkTree sheet={syntheticReading("bid-karang-bahari")!} />);
  expect(screen.getByRole("textbox", { name: "Cari item" })).toHaveValue("");
  expect(item(/^I PEKERJAAN PERSIAPAN$/)).toHaveAttribute("aria-expanded", "true");
});
