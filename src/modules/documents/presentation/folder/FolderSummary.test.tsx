import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { FolderFile, ReadyFolderCheck } from "../../domain/folder";
import { FolderSummary } from "./FolderSummary";

afterEach(cleanup);

const file = (
  patch: Partial<FolderFile> & Pick<FolderFile, "id" | "name" | "role">,
): FolderFile => ({
  format: patch.name.endsWith(".pdf") ? "PDF" : "XLSX",
  byteSize: 8000,
  version: "1",
  vendorName: null,
  problem: null,
  alreadyPresent: false,
  sourceUrl: `/files/${patch.id}`,
  ...patch,
});
const check = (files: FolderFile[]): ReadyFolderCheck => ({
  status: "READY",
  checkId: "check-2",
  folder: { id: "f", name: "Perbaikan Dermaga", url: "https://drive.google.com/drive/folders/f" },
  usedBy: [],
  files,
});
const open = (
  files: FolderFile[],
  documents = { oe: true, vendors: [] as never[] },
  onRetry = vi.fn(),
) =>
  render(
    <FolderSummary
      check={check(files)}
      recheck={{ alreadyTaken: 3, documents }}
      procurementHasOE={documents.oe}
      taking={false}
      takeFailed={false}
      onTake={vi.fn()}
      onClose={vi.fn()}
      onRetry={onRetry}
    />,
  );
const card = (name: string) => within(screen.getByRole("rowheader", { name }).closest("tr")!);

it("shows the new or changed files of Periksa lagi with what the Pengadaan already has", () => {
  open(
    [
      file({
        id: "rp-karang",
        name: "Penawaran Karang.xlsx",
        role: "VENDOR_BID",
        vendorName: "PT Karang Bahari Wiratama",
        alreadyPresent: true,
        change: "CHANGED",
      }),
      file({
        id: "a5-baru",
        name: "Form A5 Baru.pdf",
        role: "FORM_A5",
        vendorName: "CV Baru Contoh",
        change: "NEW",
      }),
    ],
    {
      oe: true,
      vendors: [{ name: "pt karang bahari wiratama", formA5: true, offer: true }] as never[],
    },
  );
  expect(
    screen.getByText("2 berkas baru atau berubah · 2 Vendor · 3 berkas sudah diambil sebelumnya"),
  ).toBeInTheDocument();
  expect(screen.getByText("OE · sudah ada")).toBeInTheDocument();
  const karang = card("PT Karang Bahari Wiratama");
  expect(karang.getByText("Form A5 · sudah ada")).toBeInTheDocument();
  expect(karang.getByText("Penawaran Karang.xlsx")).toBeInTheDocument();
  expect(karang.getByText("Sudah ada")).toBeInTheDocument();
  expect(karang.getByText("Berubah")).toBeInTheDocument();
  const baru = card("CV Baru Contoh");
  expect(baru.getByText("Form A5 Baru.pdf")).toBeInTheDocument();
  expect(baru.getByText("Baru")).toBeInTheDocument();
  // The new Vendor still lacks its Rincian Penawaran, as in the first check.
  expect(baru.getByText("Rincian Penawaran")).toHaveTextContent("Rincian Penawaran, belum ada");
  expect(screen.getByText("1 dokumen kurang")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ambil 1 berkas" })).toBeEnabled();
});

it("marks a missing OE when the Pengadaan has none", () => {
  open([file({ id: "a5", name: "Form A5.pdf", role: "FORM_A5", vendorName: "CV Baru" })], {
    oe: false,
    vendors: [],
  });
  expect(screen.getByText("OE")).toHaveTextContent("OE, belum ada");
  expect(screen.getByText("2 dokumen kurang")).toBeInTheDocument();
});

it("says when nothing is new or changed", () => {
  open([]);
  expect(screen.getByText("Tidak ada berkas baru atau berubah.")).toBeInTheDocument();
  expect(screen.queryByText(/Tidak ada OE, Form A5/)).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Owner Estimate (OE)" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ambil 0 berkas" })).toBeDisabled();
});

it("shows the OE above a table that holds only the Vendors", () => {
  open(
    [
      file({ id: "oe", name: "OE.xlsx", role: "OE" }),
      file({ id: "a5", name: "Form A5.pdf", role: "FORM_A5", vendorName: "CV Baru" }),
    ],
    { oe: false, vendors: [] },
  );
  const table = within(screen.getByRole("table", { name: "Vendor" }));
  expect(table.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
    "Vendor",
    "Form A5",
    "Rincian Penawaran",
  ]);
  expect(table.queryByText("OE.xlsx")).not.toBeInTheDocument();
  expect(table.queryByText("Owner Estimate (OE)")).not.toBeInTheDocument();
  expect(screen.getByText("OE.xlsx")).toBeInTheDocument();
});

it("reads the folder again with Ulangi", () => {
  const onRetry = vi.fn();
  open([file({ id: "oe", name: "OE.xlsx", role: "OE" })], undefined, onRetry);
  screen.getByRole("button", { name: "Ulangi" }).click();
  expect(onRetry).toHaveBeenCalledOnce();
});

it("warns that the Pengadaan already has an OE and leaves the folder's OE out", () => {
  render(
    <FolderSummary
      check={check([
        file({ id: "oe-baru", name: "OE baru.xlsx", role: "OE" }),
        file({ id: "oe-lain", name: "OE lain.xlsx", role: "OE" }),
        file({ id: "a5-baru", name: "Form A5 Baru.pdf", role: "FORM_A5", vendorName: "CV Baru" }),
      ])}
      procurementHasOE
      taking={false}
      takeFailed={false}
      onTake={vi.fn()}
      onClose={vi.fn()}
      onRetry={vi.fn()}
    />,
  );
  expect(screen.getByRole("status")).toHaveTextContent(
    "OE sudah ada di Pengadaan ini. OE dari folder tidak diambil.",
  );
  expect(screen.getByText("OE baru.xlsx")).toBeInTheDocument();
  expect(screen.getByText("OE lain.xlsx")).toBeInTheDocument();
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ambil 1 berkas" })).toBeEnabled();
});
