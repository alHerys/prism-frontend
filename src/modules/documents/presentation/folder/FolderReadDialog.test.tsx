import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FolderReadDialog } from "./FolderReadDialog";
import type { FolderReadView } from "./FolderReadDialog";
import type { FolderFile, FolderListing } from "../../domain/folder";

afterEach(cleanup);

const LISTING: FolderListing = {
  status: "LISTED",
  checkId: "check-1",
  folder: { id: "f", name: "Perbaikan Dermaga", url: "https://drive.google.com/drive/folders/f" },
  usedBy: [],
  items: [
    { id: "oe", name: "OE Dermaga.xlsx", format: "XLSX", readable: true, chosen: true },
    { id: "a5", name: "Form A5 Karang.pdf", format: "PDF", readable: true, chosen: true },
    { id: "sub", name: "Arsip Revisi", format: "FOLDER", readable: false, chosen: false },
    { id: "foto", name: "Foto Lokasi.jpg", format: "OTHER", readable: false, chosen: false },
  ],
};

function dialog(view: FolderReadView) {
  const handlers = { onRead: vi.fn(), onRetry: vi.fn(), onShow: vi.fn(), onCancel: vi.fn() };
  render(<FolderReadDialog folder="Perbaikan Dermaga" view={view} {...handlers} />);
  return handlers;
}

describe("choosing the files to read", () => {
  it("starts with every spreadsheet and PDF, and shows the rest greyed with a reason", () => {
    const handlers = dialog({ phase: "choosing", listing: LISTING });
    expect(screen.getByRole("dialog", { name: "Perbaikan Dermaga" })).toBeInTheDocument();
    expect(screen.getByText("Pilih berkas yang dibaca")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "OE Dermaga.xlsx" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Form A5 Karang.pdf" })).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Arsip Revisi: Subfolder tidak dibaca" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("checkbox", { name: "Foto Lokasi.jpg: Jenis berkas tidak dibaca" }),
    ).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Semua" })).toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "OE Dermaga.xlsx" }));
    fireEvent.click(screen.getByRole("button", { name: "Baca 1 berkas" }));
    expect(handlers.onRead).toHaveBeenCalledWith(["a5"]);
  });

  it("reads nothing while nothing is chosen, and Batal stops the check", () => {
    const handlers = dialog({ phase: "choosing", listing: LISTING });
    fireEvent.click(screen.getByRole("checkbox", { name: "Semua" }));
    expect(screen.getByRole("button", { name: "Baca 0 berkas" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Semua" }));
    expect(screen.getByRole("button", { name: "Baca 2 berkas" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(handlers.onCancel).toHaveBeenCalledTimes(1);
  });

  it("marks at Periksa lagi what is new, changed, or not read, and leaves the rest unchosen", () => {
    dialog({
      phase: "choosing",
      listing: {
        ...LISTING,
        items: [
          { id: "1", name: "Baru.pdf", format: "PDF", readable: true, chosen: true, before: "NEW" },
          {
            id: "2",
            name: "Ubah.xlsx",
            format: "XLSX",
            readable: true,
            chosen: true,
            before: "CHANGED",
          },
          {
            id: "3",
            name: "Gagal.xlsx",
            format: "XLSX",
            readable: true,
            chosen: true,
            before: "NOT_READ",
          },
          {
            id: "4",
            name: "Lama.xlsx",
            format: "XLSX",
            readable: true,
            chosen: false,
            before: "READ",
          },
          {
            id: "5",
            name: "Lewat.xlsx",
            format: "XLSX",
            readable: true,
            chosen: false,
            before: "NOT_CHOSEN",
          },
        ],
      },
    });
    const row = (name: string) => screen.getByRole("checkbox", { name: new RegExp(name) });
    expect(row("Baru.pdf")).toBeChecked();
    expect(row("Ubah.xlsx")).toBeChecked();
    expect(row("Gagal.xlsx")).toBeChecked();
    expect(row("Lama.xlsx")).not.toBeChecked();
    expect(row("Lewat.xlsx")).not.toBeChecked();
    for (const tag of ["Baru", "Berubah", "Belum terbaca", "Sudah dibaca", "Tidak dipilih"])
      expect(screen.getByText(tag)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Baca 3 berkas" })).toBeEnabled();
  });
});

describe("reading the chosen files", () => {
  it("shows the count, and each file waiting, with its steps, done, or not read", () => {
    const handlers = dialog({
      phase: "reading",
      listing: LISTING,
      fileIds: ["oe", "a5"],
      startedAt: Date.now(),
      progress: {
        read: 1,
        total: 2,
        files: [
          { id: "oe", name: "OE Dermaga.xlsx", state: "DONE", role: "OE", problem: null },
          { id: "a5", name: "Form A5 Karang.pdf", state: "READING", step: "CHECK" },
        ],
      },
    });
    expect(screen.getByText("Membaca berkas 1 dari 2")).toBeInTheDocument();
    const steps = screen.getByRole("list", { name: "Langkah membaca Form A5 Karang.pdf" });
    expect(
      within(steps)
        .getAllByRole("listitem")
        .map((step) => step.textContent),
    ).toEqual(["Berkas diterima", "Memeriksa berkas"]);
    expect(screen.getByText("OE")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(handlers.onCancel).toHaveBeenCalledTimes(1);
  });

  it("shows a file not started yet as waiting, and a failed one as not read", () => {
    dialog({
      phase: "reading",
      listing: LISTING,
      fileIds: ["oe", "a5"],
      startedAt: Date.now(),
      progress: {
        read: 1,
        total: 2,
        files: [
          {
            id: "oe",
            name: "OE Dermaga.xlsx",
            state: "DONE",
            role: "OE",
            problem: null,
            notRead: true,
          },
          { id: "a5", name: "Form A5 Karang.pdf", state: "WAITING" },
        ],
      },
    });
    expect(screen.getByText("Berkas belum bisa dibaca.")).toBeInTheDocument();
    expect(screen.getByText("Menunggu")).toBeInTheDocument();
  });
});

const read = (id: string, patch: Partial<FolderFile>): FolderFile => ({
  id,
  name: `${id}.xlsx`,
  format: "XLSX",
  byteSize: 10,
  version: "1",
  role: "OE",
  vendorName: null,
  problem: null,
  alreadyPresent: false,
  sourceUrl: null,
  ...patch,
});

describe("the end summary", () => {
  it("counts each kind, offers Coba lagi on a file not read, and Lihat hasil", () => {
    const handlers = dialog({
      phase: "summary",
      check: {
        status: "READY",
        checkId: "check-1",
        folder: LISTING.folder,
        usedBy: [],
        files: [
          read("oe", {}),
          read("a5", { role: "FORM_A5", format: "PDF" }),
          read("hadir", { role: "OTHER", problem: "NOT_INPUT" }),
          read("gagal", { role: "VENDOR_BID", notRead: true }),
        ],
      },
    });
    expect(screen.getByText("4 berkas selesai diperiksa")).toBeInTheDocument();
    const tiles = screen.getAllByRole("listitem").map((tile) => tile.textContent);
    expect(tiles).toEqual(["1OE", "0Rincian Penawaran", "1Form A5", "1Tidak dipakai"]);
    const failed = screen.getByRole("alert");
    expect(failed).toHaveTextContent("gagal.xlsx");
    fireEvent.click(within(failed).getByRole("button", { name: "Coba lagi" }));
    expect(handlers.onRetry).toHaveBeenCalledWith(["gagal"]);
    fireEvent.click(screen.getByRole("button", { name: "Lihat hasil" }));
    expect(handlers.onShow).toHaveBeenCalledTimes(1);
  });
});
