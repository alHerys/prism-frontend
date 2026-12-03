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
/** The rows the tree shows, in order, by name. */
const expectRows = (names: (string | RegExp)[]) => {
  const rows = screen.getAllByRole("treeitem");
  expect(rows).toHaveLength(names.length);
  names.forEach((name, index) => expect(rows[index]).toHaveAccessibleName(name));
};

it("builds Kelompok Pekerjaan and Item Pekerjaan from the OE rows, everything open at first", () => {
  render(<WorkTree sheet={oe()} />);
  expect(item(/^I PEKERJAAN PERSIAPAN$/)).toHaveAttribute("aria-expanded", "true");
  expect(rowOf(/^I PEKERJAAN PERSIAPAN$/).getAllByText("9 item")[0]).toBeInTheDocument();
  expect(item(/^1\.1 Administrasi dan Keselamatan Kerja$/)).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  expect(rowOf(/^1\.1 Administrasi/).getByText("4 item")).toBeInTheDocument();
  expect(item(/^1\.1\.3 /)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Buka semua" })).toBeDisabled();

  // An Item Pekerjaan shows its Satuan, Volume and Jumlah Harga, not its Harga Satuan.
  const ponton = rowOf(/^1\.2\.3 Sewa ponton/);
  for (const text of ["hari", "45", "—", "Rp274.855.500"])
    expect(ponton.getByText(text)).toBeInTheDocument();
  expect(ponton.queryByText("Rp6.107.900")).not.toBeInTheDocument();

  // A Keterangan Pekerjaan always shows under its Item Pekerjaan, which does not fold.
  expect(item(/^1\.1\.2 Survei kondisi awal/)).not.toHaveAttribute("aria-expanded");
  open(/^1\.1\.2 Survei kondisi awal/);
  expect(rowOf(/^1\.1\.2 Survei/).getByText(/^Hasil survei diserahkan/)).toBeVisible();
  // No filter by Material or Jasa.
  expect(screen.queryByRole("button", { name: "Material & Jasa" })).not.toBeInTheDocument();
});

it("closes each Bab with its SUBTOTAL and the table with its TOTAL, neither counted as an item", () => {
  render(<WorkTree sheet={oe()} />);
  // SUBTOTAL BAB I is the last row under Bab I, after its Item Pekerjaan.
  const bab = item(/^I PEKERJAAN PERSIAPAN$/).closest("li")!;
  const under = within(bab.querySelector<HTMLElement>('[role="group"]')!).getAllByRole("treeitem");
  expect(under.at(-1)).toHaveAccessibleName("SUBTOTAL BAB I");
  expect(rowOf(/^I PEKERJAAN PERSIAPAN$/).getAllByText("9 item")[0]).toBeInTheDocument();
  // Its Jumlah as the workbook shows it, and no Satuan or Volume.
  const subtotal = rowOf(/^SUBTOTAL BAB I$/);
  for (const text of ["Rp31.180.500", "Rp500.849.600"])
    expect(subtotal.getByText(text)).toBeVisible();
  expect(subtotal.queryByText("—")).not.toBeInTheDocument();
  expect(rowOf(/^SUBTOTAL BAB IV$/).getByText("-")).toBeVisible();
  // TOTAL closes the table, outside every Bab.
  const total = screen.getAllByRole("treeitem").at(-1)!;
  expect(total).toHaveAccessibleName("TOTAL");
  expect(total).toHaveAttribute("aria-level", "1");
  for (const text of ["Rp2.640.720.100", "Rp1.781.435.700"])
    expect(rowOf(/^TOTAL$/).getByText(text)).toBeVisible();
  expect(screen.getByRole("button", { name: "Semua 45" })).toBeInTheDocument();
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
  const survey = rowOf(/^1\.1\.2 Survei kondisi awal/);
  expect(survey.getAllByText("2 item")[0]).toBeInTheDocument();
  expect(screen.queryByText(/tidak terbaca/)).not.toBeInTheDocument();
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

  // A Keterangan Pekerjaan found keeps its Item Pekerjaan.
  search("survei diserahkan");
  expect(screen.getAllByRole("treeitem", { name: /^\d+\.\d+\.\d+ / })).toHaveLength(1);
  expect(rowOf(/^1\.1\.2 Survei kondisi awal/).getByText(/^Hasil survei diserahkan/)).toBeVisible();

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

it("reads a synthetic Rincian Penawaran the same way, without its signature lines", () => {
  render(<WorkTree sheet={syntheticReading("bid-karang-bahari")!} />);
  expect(screen.getAllByRole("treeitem", { name: /^[IV]+ / })).toHaveLength(4);
  expect(screen.getByRole("button", { name: "Semua 45" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Buka semua" }));
  const ponton = rowOf(/^1\.2\.3 Sewa ponton/);
  for (const text of ["hari", "45", "Rp280.215.000"]) expect(ponton.getByText(text)).toBeVisible();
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
  expect(item(/^2\.2 Perbaikan Beton$/)).toHaveAttribute("aria-expanded", "true");
});

it("starts again with everything open when it is given another sheet", () => {
  const { rerender } = render(<WorkTree sheet={oe()} />);
  fireEvent.click(screen.getByRole("button", { name: "Ciutkan semua" }));
  search("beton");
  rerender(<WorkTree sheet={syntheticReading("bid-karang-bahari")!} />);
  expect(screen.getByRole("textbox", { name: "Cari item" })).toHaveValue("");
  expect(item(/^I PEKERJAAN PERSIAPAN$/)).toHaveAttribute("aria-expanded", "true");
});

/** The synthetic OE as the server's reader labels it: two Item Pekerjaan and a Kelompok. */
const labelled = () => {
  const sheet = oe();
  const change: Record<string, (row: SpreadsheetRow) => SpreadsheetRow> = {
    "1.2": (row) => ({
      ...row,
      checks: [{ code: "GROUP_TOTAL", reason: "Total tidak sama dengan jumlah item" }],
    }),
    "1.2.3": (row) => ({
      ...row,
      checks: [{ code: "SERVICES_AMOUNT", reason: "Volume × harga Jasa ≠ jumlah" }],
    }),
    // The page and the server both find the missing Satuan: one label.
    "2.3.5": (row) => ({
      ...row,
      unit: { ...row.unit!, state: "BLANK", value: null },
      checks: [{ code: "UNIT_MISSING", reason: "Satuan tidak terbaca" }],
    }),
  };
  return { ...sheet, rows: sheet.rows.map((row) => change[row.number]?.(row) ?? row) };
};

it("shows the server's labels with their reasons and keeps a labelled Kelompok in Perlu dicek", () => {
  render(<WorkTree sheet={labelled()} />);
  const group = rowOf(/^1\.2 Mobilisasi dan Fasilitas/);
  expect(group.getByText("Total tidak sama dengan jumlah item")).toBeVisible();
  expect(group.getByText("5 item · 1 perlu dicek")).toBeVisible();
  expect(rowOf(/^2\.3\.5 Anoda korban/).getAllByText("Satuan tidak terbaca")).toHaveLength(1);

  fireEvent.click(screen.getByRole("button", { name: "Perlu dicek 3" }));
  expect(screen.getAllByRole("treeitem", { name: /^\d+\.\d+\.\d+/ })).toHaveLength(2);
  expect(item(/^1\.2 Mobilisasi dan Fasilitas/)).toBeInTheDocument();
  expect(rowOf(/^1\.2\.3 Sewa ponton/).getByText("Volume × harga Jasa ≠ jumlah")).toBeVisible();
});

it("labels a subtotal whose Jumlah could not be read and keeps it with its Bab in Perlu dicek", () => {
  const sheet = oe();
  const subtotal = sheet.rows.find((row) => row.description === "SUBTOTAL BAB I")!;
  render(
    <WorkTree
      sheet={{
        ...sheet,
        rows: sheet.rows.map((row) =>
          row === subtotal ? { ...row, material: { ...row.material, ...UNREAD } } : row,
        ),
      }}
    />,
  );
  expect(rowOf(/^SUBTOTAL BAB I$/).getByText("Jumlah Harga Material tidak terbaca")).toBeVisible();
  expect(rowOf(/^SUBTOTAL BAB I$/).getByText("—")).toBeVisible();
  expect(rowOf(/^I PEKERJAAN PERSIAPAN$/).getAllByText("9 item · 1 perlu dicek")[0]).toBeVisible();
  expect(screen.getByRole("button", { name: "Semua 45" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Perlu dicek 1" }));
  expectRows(["I PEKERJAAN PERSIAPAN", "SUBTOTAL BAB I"]);
  expect(rowOf(/^I PEKERJAAN PERSIAPAN$/).getAllByText("0 item · 1 perlu dicek")[0]).toBeVisible();
});

it("searches subtotals with their Bab: a Bab found shows its subtotal, the TOTAL only when searched", () => {
  render(<WorkTree sheet={oe()} />);
  search("2.2.3");
  expectRows([/^II PEKERJAAN/, "2.2 Perbaikan Beton", /^2\.2\.3 /, "SUBTOTAL BAB II"]);
  expect(rowOf(/^II PEKERJAAN/).getAllByText("1 item")[0]).toBeVisible();

  search("total");
  expect(screen.getAllByRole("treeitem", { name: /TOTAL/ })).toHaveLength(5);
  expect(screen.getAllByRole("treeitem").at(-1)).toHaveAccessibleName("TOTAL");
});

it("shows a Jumlah as the workbook does: rounded to its decimals, zero as a dash", () => {
  const sheet = oe();
  const ponton = sheet.rows.find((row) => row.number === "1.2.3")!;
  const rows = sheet.rows.map((row) =>
    row === ponton
      ? {
          ...row,
          material: { ...row.services, value: "0" },
          services: { ...row.services, value: "274855499.6", format: undefined },
        }
      : row,
  );
  render(<WorkTree sheet={{ ...sheet, rows }} />);
  const shown = rowOf(/^1\.2\.3 Sewa ponton/);
  // No decimals in the format: rounded to the whole Rupiah, half up.
  expect(shown.getByText("Rp274.855.500")).toBeVisible();
  expect(shown.getByText("-")).toBeVisible();
});

it("shows a Volume rounded half up to two decimals, without zeros after them", () => {
  const sheet = oe();
  const volumes: Record<string, string> = {
    "2.2.1": "527.8815765",
    "2.2.2": "12.925",
    "2.2.3": "56.96",
    "2.2.4": "1.000",
    "2.2.5": "1240.5",
  };
  const rows = sheet.rows.map((row) =>
    volumes[row.number] ? { ...row, volume: { ...row.volume!, value: volumes[row.number] } } : row,
  );
  render(<WorkTree sheet={{ ...sheet, rows }} />);
  expect(rowOf(/^2\.2\.1 /).getByText("527,88")).toBeVisible();
  expect(rowOf(/^2\.2\.2 /).getByText("12,93")).toBeVisible();
  expect(rowOf(/^2\.2\.3 /).getByText("56,96")).toBeVisible();
  expect(rowOf(/^2\.2\.4 /).getByText("1")).toBeVisible();
  expect(rowOf(/^2\.2\.5 /).getByText("1.240,5")).toBeVisible();
  // Whole volumes stay as they are.
  expect(rowOf(/^1\.2\.3 Sewa ponton/).getByText("45")).toBeVisible();
});

/** The synthetic OE with a Keterangan under Bab I, and a Kelompok holding only a Keterangan. */
const groupNotes = () => {
  const sheet = oe();
  const bab = sheet.rows.find((row) => row.number === "I")!;
  const note = sheet.rows.find((row) => row.kind === "NOTE")!;
  const spec = { ...note, id: "spec", sourceRow: 1001, parentId: bab.id };
  spec.description = "Data teknis: dermaga beton 120 m";
  const data = { ...bab, id: "data", sourceRow: 1002, number: "V", description: "DATA LOKASI" };
  const site = { ...note, id: "site", sourceRow: 1003, parentId: data.id };
  site.description = "Lokasi di sisi timur kolam pelabuhan";
  const rows = sheet.rows.flatMap((row) => (row === bab ? [row, spec] : [row]));
  return { ...sheet, rows: [...rows, data, site] };
};

it("hides the Keterangan of a Kelompok with it when the Kelompok folds", () => {
  render(<WorkTree sheet={groupNotes()} />);
  expect(
    rowOf(/^I PEKERJAAN PERSIAPAN$/).getByText("Data teknis: dermaga beton 120 m"),
  ).toBeVisible();
  open(/^I PEKERJAAN PERSIAPAN$/);
  expect(screen.queryByText("Data teknis: dermaga beton 120 m")).not.toBeInTheDocument();
  open(/^I PEKERJAAN PERSIAPAN$/);
  expect(screen.getByText("Data teknis: dermaga beton 120 m")).toBeVisible();

  // A Kelompok with only a Keterangan folds too.
  expect(item(/^V DATA LOKASI$/)).toHaveAttribute("aria-expanded", "true");
  open(/^V DATA LOKASI$/);
  expect(item(/^V DATA LOKASI$/)).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByText(/^Lokasi di sisi timur/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Buka semua" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Buka semua" }));
  expect(screen.getByText(/^Lokasi di sisi timur/)).toBeVisible();

  // The Keterangan of an Item Pekerjaan stays.
  fireEvent.click(screen.getByRole("button", { name: "Ciutkan semua" }));
  expect(screen.queryByText("Data teknis: dermaga beton 120 m")).not.toBeInTheDocument();
  expect(screen.queryByText(/^Lokasi di sisi timur/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ciutkan semua" })).toBeDisabled();
  search("survei kondisi");
  expect(item(/^1\.1\.2 Survei kondisi awal/)).not.toHaveAttribute("aria-expanded");
  expect(rowOf(/^1\.1\.2 Survei/).getByText(/^Hasil survei diserahkan/)).toBeVisible();
});

/** The synthetic OE with 2.2.5 written as a priced "-" line of its own under 2.2.4. */
const pricedChild = (change: (row: SpreadsheetRow) => SpreadsheetRow = (row) => row) => {
  const sheet = oe();
  const parent = sheet.rows.find((row) => row.number === "2.2.4")!;
  const rows = sheet.rows.map((row) =>
    row.number === "2.2.5"
      ? change({
          ...row,
          number: "",
          numberSource: undefined,
          bullet: { value: "-" as const, cell: "A35" },
          parentId: parent.id,
          level: parent.level + 1,
        })
      : row,
  );
  return { ...sheet, rows };
};

it("keeps an Item Pekerjaan with priced lines under it an item that folds them", () => {
  render(<WorkTree sheet={pricedChild()} />);
  const besi = item(/^2\.2\.4 Besi tulangan/);
  expect(besi).toHaveAttribute("aria-expanded", "true");
  // Its own Satuan, Volume and Jumlah, not a count of what is under it.
  const row = within(besi.closest(".work-tree-row")! as HTMLElement);
  for (const text of ["kg", "4.600", "Rp73.140.000", "Rp18.400.000"])
    expect(row.getByText(text)).toBeVisible();
  expect(row.queryByText(/item/)).not.toBeInTheDocument();
  // The priced line sits under it with its own figures.
  const lapis = item(/^Pelapisan pelindung beton/);
  expect(lapis).toHaveAttribute("aria-level", "4");
  for (const text of ["m²", "410", "Rp103.853.000", "Rp38.253.000"])
    expect(rowOf(/^Pelapisan pelindung beton/).getByText(text)).toBeVisible();
  // Both count as Item Pekerjaan.
  expect(rowOf(/^2\.2 Perbaikan Beton$/).getAllByText("5 item")[0]).toBeVisible();
  expect(screen.getByRole("button", { name: "Semua 45" })).toBeInTheDocument();

  open(/^2\.2\.4 Besi tulangan/);
  expect(screen.queryByRole("treeitem", { name: /^Pelapisan/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Ciutkan semua" }));
  fireEvent.click(screen.getByRole("button", { name: "Buka semua" }));
  expect(item(/^Pelapisan pelindung beton/)).toBeInTheDocument();
});

it("keeps a priced row without a Volume of its own a Kelompok of the lines under it", () => {
  const sheet = pricedChild();
  const rows = sheet.rows.map((row) =>
    row.number === "2.2.4"
      ? { ...row, volume: { ...row.volume!, state: "BLANK" as const, value: null } }
      : row,
  );
  render(<WorkTree sheet={{ ...sheet, rows }} />);
  expect(rowOf(/^2\.2\.4 Besi tulangan/).getAllByText("1 item")[0]).toBeVisible();
  expect(rowOf(/^2\.2 Perbaikan Beton$/).getAllByText("4 item")[0]).toBeVisible();
});

/** Bab II down to the priced line under 2.2.4, and the subtotal of the Bab. */
const underBesi = [
  /^II PEKERJAAN/,
  "2.2 Perbaikan Beton",
  /^2\.2\.4 Besi/,
  /^Pelapisan/,
  "SUBTOTAL BAB II",
];

it("searches an Item Pekerjaan and its priced lines like a Kelompok", () => {
  render(
    <WorkTree
      sheet={pricedChild((row) => ({ ...row, services: { ...row.services, ...UNREAD } }))}
    />,
  );
  search("pelapisan");
  expectRows(underBesi);
  expect(rowOf(/^2\.2 Perbaikan Beton$/).getAllByText("2 item · 1 perlu dicek")[0]).toBeVisible();

  // An item found keeps the lines under it.
  search("besi tulangan");
  expectRows(underBesi);

  search("");
  fireEvent.click(screen.getByRole("button", { name: "Perlu dicek 1" }));
  expectRows(underBesi);
  expect(rowOf(/^Pelapisan/).getByText("Jumlah Harga Jasa tidak terbaca")).toBeVisible();
});

it("finds a Kelompok by its own title or Keterangan when nothing is under it", () => {
  const sheet = groupNotes();
  const rows = sheet.rows.map((row) =>
    row.id === "site" ? { ...row, description: "", descriptionUnavailable: true } : row,
  );
  render(<WorkTree sheet={groupNotes()} />);
  search("data lokasi");
  expectRows(["V DATA LOKASI"]);
  expect(screen.getByText(/^Lokasi di sisi timur/)).toBeVisible();
  search("sisi timur");
  expectRows(["V DATA LOKASI"]);
  cleanup();

  // A Keterangan that needs a check keeps its Kelompok in Perlu dicek.
  render(<WorkTree sheet={{ ...sheet, rows }} />);
  fireEvent.click(screen.getByRole("button", { name: "Perlu dicek 1" }));
  expectRows(["V DATA LOKASI"]);
  expect(screen.getByText("Uraian tidak terbaca")).toBeVisible();
});
