import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { syntheticReading } from "../../../../infrastructure/local/fixtures/synthetic/price-sheets";
import type { DriveSheetItem } from "../../domain/drive-batch";
import type { DriveItemStatus } from "../../domain/drive-batch";
import { DriveSheetPanel } from "./DriveSheetPanel";

afterEach(cleanup);

const file = {
  id: "f-oe",
  name: "Data 1.xlsx",
  format: "XLSX" as const,
  byteSize: 100,
  version: "1",
  role: "OE" as const,
  vendorName: null,
  problem: null,
  alreadyPresent: false,
  sourceUrl: "/api/drive/files/1/content",
};

function panel(item: DriveSheetItem, status: DriveItemStatus) {
  const onOpen = vi.fn();
  render(
    <DriveSheetPanel
      item={item}
      status={status}
      onOpen={onOpen}
      onChooseSheet={() => undefined}
      onNameVendor={() => undefined}
      onConfirm={() => undefined}
    />,
  );
  return onOpen;
}

it("reads the tables when it opens", () => {
  const onOpen = panel({ kind: "OE", id: "f-oe", file, phase: "ready" }, "periksa");
  expect(onOpen).toHaveBeenCalledTimes(1);
});

it("shows a file that could not be read without reading it again until Coba lagi", () => {
  const onOpen = panel(
    {
      kind: "OE",
      id: "f-oe",
      file: { ...file, notRead: true },
      phase: "ready",
      error: "Berkas belum bisa dibaca.",
    },
    "gagal",
  );
  expect(screen.getByRole("alert")).toHaveTextContent("Berkas belum bisa dibaca.");
  expect(onOpen).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
  expect(onOpen).toHaveBeenCalledTimes(1);
});

it("shows the warnings of the table above it", () => {
  const sheet = {
    ...syntheticReading("oe-dermaga")!,
    warnings: ["Berkas memuat lebih dari satu Kelompok Harga. Pastikan kelompok yang dipakai."],
  };
  panel(
    {
      kind: "OE",
      id: "f-oe",
      file,
      phase: "ready",
      workbook: { id: "pending-1", sheets: [sheet] },
      sheetId: sheet.id,
    },
    "periksa",
  );
  expect(
    screen.getByText(
      "Berkas memuat lebih dari satu Kelompok Harga. Pastikan kelompok yang dipakai.",
    ),
  ).toBeInTheDocument();
});
