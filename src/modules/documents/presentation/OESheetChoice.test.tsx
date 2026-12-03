import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { syntheticReading } from "../../../infrastructure/local/fixtures/synthetic/price-sheets";
import type { PreparedSpreadsheet } from "../application/spreadsheet-ports";
import type { SpreadsheetSheet } from "../domain/spreadsheet";
import { OESheetChoice } from "./OESheetChoice";

afterEach(cleanup);

/** Two detail tables read from one workbook: the synthetic OE and Rincian Penawaran. */
const tables = (): SpreadsheetSheet[] => [
  { ...syntheticReading("oe-dermaga")!, id: "SIPIL", name: "SIPIL" },
  { ...syntheticReading("bid-karang-bahari")!, id: "MEKANIKAL", name: "MEKANIKAL" },
];

const choice = (sheetId?: string) =>
  ({
    id: "oe-source-1",
    name: "OE.xlsx",
    sheets: tables().map((table) => ({
      id: table.id,
      name: table.name,
      rows: table.rows.length,
      table,
    })),
    ...(sheetId ? { sheetId } : {}),
  }) as PreparedSpreadsheet;

const show = (prepared: PreparedSpreadsheet) => {
  const onChoose = vi.fn(async () => undefined);
  const onCancel = vi.fn();
  render(<OESheetChoice choice={prepared} busy={false} onChoose={onChoose} onCancel={onCancel} />);
  return { onChoose, onCancel, dialog: within(screen.getByRole("dialog")) };
};

const preview = () => screen.getByRole("table", { name: /^Pratinjau / });

it("asks in a dialog with each table's items and total, the reader's choice picked and previewed", () => {
  const { dialog, onChoose } = show(choice("MEKANIKAL"));
  expect(screen.getByRole("dialog", { name: "Pilih tabel rincian" })).toBeVisible();
  const sipil = dialog.getByRole("radio", { name: /^SIPIL/ });
  const mekanikal = dialog.getByRole("radio", { name: /^MEKANIKAL/ });
  expect(mekanikal).toBeChecked();
  expect(sipil).not.toBeChecked();
  // Item Pekerjaan counted, the TOTAL row as printed, and the reader's choice marked.
  const offer = tables()[1];
  const items = offer.rows.filter((row) => row.kind === "ITEM").length;
  expect(mekanikal.closest("label")).toHaveTextContent(`${items} Item Pekerjaan`);
  expect(mekanikal.closest("label")).toHaveTextContent("Dipilih PRISM");
  expect(sipil.closest("label")).not.toHaveTextContent("Dipilih PRISM");

  // The preview shows the first rows of the picked table, from the reading already done.
  expect(preview()).toHaveAccessibleName("Pratinjau MEKANIKAL");
  expect(within(preview()).getByText("PEKERJAAN PERSIAPAN")).toBeVisible();

  fireEvent.click(sipil);
  expect(preview()).toHaveAccessibleName("Pratinjau SIPIL");
  fireEvent.click(dialog.getByRole("button", { name: "Gunakan tabel SIPIL" }));
  expect(onChoose).toHaveBeenCalledWith("SIPIL");
});

it("shows a table's TOTAL as the workbook prints it", () => {
  const { dialog } = show(choice("SIPIL"));
  const total = tables()[0].rows.find((row) => row.kind === "TOTAL")!;
  const material = total.material.value!;
  expect(dialog.getByRole("radio", { name: /^SIPIL/ }).closest("label")).toHaveTextContent(
    `Rp${Number(material.split(".")[0]).toLocaleString("id-ID")}`,
  );
});

it("waits for a choice when the reader chose none, and cancels", () => {
  const { dialog, onCancel } = show(choice());
  expect(dialog.queryByRole("radio", { checked: true })).toBeNull();
  expect(dialog.getByRole("button", { name: /^Gunakan tabel/ })).toBeDisabled();
  expect(screen.queryByRole("table", { name: /^Pratinjau / })).toBeNull();
  fireEvent.click(dialog.getByRole("button", { name: "Batal" }));
  expect(onCancel).toHaveBeenCalled();
});
