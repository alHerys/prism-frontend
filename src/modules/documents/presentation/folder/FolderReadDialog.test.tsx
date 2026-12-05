import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FolderReadDialog } from "./FolderReadDialog";
import type { FolderReadView } from "./FolderReadDialog";
import type { FolderFile, FolderListing, ReadyFolderCheck } from "../../domain/folder";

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

function dialog(view: FolderReadView, extra: Partial<Parameters<typeof FolderReadDialog>[0]> = {}) {
  const handlers = {
    onRead: vi.fn(),
    onRetry: vi.fn(),
    onTake: vi.fn(),
    onCancel: vi.fn(),
    onClose: vi.fn(),
  };
  render(
    <FolderReadDialog
      folder="Perbaikan Dermaga"
      view={view}
      procurementHasOE={false}
      {...handlers}
      {...extra}
    />,
  );
  return handlers;
}

/** The three steps on the left, and which one is under way. */
function steps() {
  const rail = screen.getByRole("list", { name: "Langkah" });
  return within(rail)
    .getAllByRole("listitem")
    .map((step) => `${step.textContent}${step.getAttribute("aria-current") ? " ←" : ""}`);
}

describe("the steps of a check", () => {
  it("marks Pilih berkas, then Baca berkas, then Ambil berkas as the step under way", () => {
    dialog({ phase: "choosing", listing: LISTING });
    expect(steps()).toEqual(["Pilih berkas ←", "Baca berkas", "Ambil berkas"]);
    cleanup();
    dialog({ phase: "reading", listing: LISTING, fileIds: ["oe"], startedAt: Date.now() });
    expect(steps()).toEqual(["Pilih berkas", "Baca berkas ←", "Ambil berkas"]);
    cleanup();
    dialog({ phase: "ready", check: checkOf([]), taking: false, takeFailed: false });
    expect(steps()).toEqual(["Pilih berkas", "Baca berkas", "Ambil berkas ←"]);
  });
});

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

const checkOf = (files: FolderFile[]): ReadyFolderCheck => ({
  status: "READY",
  checkId: "check-1",
  folder: LISTING.folder,
  usedBy: [],
  files,
});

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
const ready = (files: FolderFile[], patch: { taking?: boolean; takeFailed?: boolean } = {}) =>
  ({ phase: "ready", check: checkOf(files), taking: false, takeFailed: false, ...patch }) as const;
/** One part of the checklist: the OE, or a Vendor. */
const part = (name: string) => within(screen.getByRole("group", { name }));
/** A line of the checklist: the document, ticked when the Pengadaan gets or has it. */
const line = (group: ReturnType<typeof part>, document: string) =>
  group.getByRole("listitem", { name: new RegExp(`^${document}`) });

const FOLDER = [
  file({ id: "oe", name: "OE.xlsx", role: "OE", notRead: true }),
  file({ id: "a5-a", name: "Form A5 Arta.pdf", role: "FORM_A5", vendorName: "CV Bukit Arta" }),
  file({
    id: "rp-a",
    name: "Penawaran Arta.xlsx",
    role: "VENDOR_BID",
    vendorName: "CV Bukit Arta",
  }),
  file({ id: "a5-s", name: "Form A5 SKT.pdf", role: "FORM_A5", vendorName: "PT Samudra" }),
  file({ id: "jadwal", name: "Jadwal.xlsx", role: "OTHER", problem: "NOT_INPUT" }),
];

describe("taking the files", () => {
  it("lists each document of the OE and each Vendor, ticked or missing, and takes them", () => {
    const handlers = dialog(ready(FOLDER));
    expect(screen.getByRole("heading", { name: "Ambil berkas" })).toBeInTheDocument();
    expect(line(part("Owner Estimate (OE)"), "OE")).toHaveAccessibleName("OE: belum ada");
    const arta = part("CV Bukit Arta");
    expect(line(arta, "Form A5")).toHaveAccessibleName("Form A5: ada");
    expect(arta.getByText("Form A5 Arta.pdf")).toBeInTheDocument();
    expect(line(arta, "Rincian Penawaran")).toHaveAccessibleName("Rincian Penawaran: ada");
    const samudra = part("PT Samudra");
    expect(line(samudra, "Rincian Penawaran")).toHaveAccessibleName("Rincian Penawaran: belum ada");
    expect(samudra.getByText("Belum ada")).toBeInTheDocument();
    // No count boxes: the checklist shows what the folder holds.
    expect(screen.queryByText("Tidak dipakai", { exact: true })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tidak dipakai (1)" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByText("2 dokumen kurang")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ambil 3 berkas" }));
    expect(handlers.onTake).toHaveBeenCalledWith(null);
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(handlers.onClose).toHaveBeenCalledTimes(1);
  });

  it("offers Coba lagi on a file not read", () => {
    const handlers = dialog(ready(FOLDER));
    const failed = screen.getByRole("alert");
    expect(failed).toHaveTextContent("OE.xlsx");
    expect(failed).toHaveTextContent("Berkas belum bisa dibaca.");
    fireEvent.click(within(failed).getByRole("button", { name: "Coba lagi" }));
    expect(handlers.onRetry).toHaveBeenCalledWith(["oe"]);
  });

  it("asks which OE to take when the folder holds more than one", () => {
    const handlers = dialog(
      ready([
        file({ id: "oe-1", name: "OE lama.xlsx", role: "OE" }),
        file({ id: "oe-2", name: "OE baru.xlsx", role: "OE" }),
      ]),
    );
    expect(
      part("Owner Estimate (OE)").getByRole("combobox", { name: "2 OE, pilih satu" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ambil 1 berkas" }));
    expect(handlers.onTake).toHaveBeenCalledWith("oe-1");
  });

  it("warns that the Pengadaan already has an OE and leaves the folder's OE out", () => {
    dialog(
      ready([
        file({ id: "oe-baru", name: "OE baru.xlsx", role: "OE" }),
        file({ id: "a5", name: "Form A5 Baru.pdf", role: "FORM_A5", vendorName: "CV Baru" }),
      ]),
      { procurementHasOE: true },
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "OE sudah ada di Pengadaan ini. OE dari folder tidak diambil.",
    );
    expect(screen.getByText("OE baru.xlsx")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ambil 1 berkas" })).toBeEnabled();
  });

  it("shows files without a Vendor name apart, not taken", () => {
    dialog(
      ready([
        file({ id: "a5", name: "Form A5 Tanpa Nama.pdf", role: "FORM_A5" }),
        file({ id: "oe", name: "OE.xlsx", role: "OE" }),
      ]),
    );
    const unknown = part("Vendor belum diketahui");
    expect(unknown.getByText("Form A5 Tanpa Nama.pdf")).toBeInTheDocument();
    expect(unknown.getByText("tidak diambil")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ambil 1 berkas" })).toBeEnabled();
  });

  it("opens Tidak dipakai and takes nothing when the folder has nothing to use", () => {
    dialog(ready([file({ id: "x", name: "Catatan.xlsx", role: "OTHER", problem: "NOT_INPUT" })]));
    expect(screen.getByText("Tidak ada OE, Form A5, atau Rincian Penawaran.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tidak dipakai (1)" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByRole("button", { name: "Ambil 0 berkas" })).toBeDisabled();
  });

  it("holds the buttons while the files are taken, and offers Coba lagi when that fails", () => {
    dialog(ready(FOLDER, { taking: true }));
    expect(screen.getByRole("button", { name: "Menyimpan…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Batal" })).toBeDisabled();
    cleanup();
    const handlers = dialog(ready(FOLDER, { takeFailed: true }));
    const banner = screen.getByText("Berkas belum tersimpan.").closest("[role=alert]")!;
    fireEvent.click(within(banner as HTMLElement).getByRole("button", { name: "Coba lagi" }));
    expect(handlers.onTake).toHaveBeenCalledWith(null);
  });
});

describe("Periksa lagi", () => {
  const documents = {
    oe: true,
    vendors: [{ name: "pt karang bahari wiratama", formA5: true, offer: true }],
  };
  it("marks new, changed, and what the Pengadaan already has, on the checklist lines", () => {
    dialog(
      ready([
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
      ]),
      { procurementHasOE: true, recheck: { alreadyTaken: 3, documents } },
    );
    expect(screen.getByText("3 berkas sudah diambil sebelumnya")).toBeInTheDocument();
    expect(line(part("Owner Estimate (OE)"), "OE")).toHaveAccessibleName("OE: sudah ada");
    const karang = part("PT Karang Bahari Wiratama");
    expect(line(karang, "Form A5")).toHaveAccessibleName("Form A5: sudah ada");
    const changed = within(line(karang, "Rincian Penawaran"));
    expect(changed.getByText("Penawaran Karang.xlsx")).toBeInTheDocument();
    expect(changed.getByText("Sudah ada")).toBeInTheDocument();
    expect(changed.getByText("Berubah")).toBeInTheDocument();
    const baru = part("CV Baru Contoh");
    expect(baru.getByText("Baru")).toBeInTheDocument();
    expect(line(baru, "Rincian Penawaran")).toHaveAccessibleName("Rincian Penawaran: belum ada");
    expect(screen.getByText("1 dokumen kurang")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ambil 1 berkas" })).toBeEnabled();
  });

  it("says when nothing is new or changed", () => {
    dialog(ready([]), { procurementHasOE: true, recheck: { alreadyTaken: 3, documents } });
    expect(screen.getByText("Tidak ada berkas baru atau berubah.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Owner Estimate (OE)" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ambil 0 berkas" })).toBeDisabled();
  });
});

describe("closing the pop-up", () => {
  it("never stops a reading on Escape, and drops the result on Escape at Ambil berkas", () => {
    const reading = dialog({ phase: "reading", listing: LISTING, fileIds: ["oe"], startedAt: 1 });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(reading.onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    cleanup();
    const result = dialog(ready(FOLDER));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(result.onClose).toHaveBeenCalledTimes(1);
  });

  it("shows the OE missing when the only file could not be read", () => {
    dialog(ready([file({ id: "oe", name: "OE.xlsx", role: "OE", notRead: true })]));
    expect(screen.getByRole("alert")).toHaveTextContent("OE.xlsx");
    expect(line(part("Owner Estimate (OE)"), "OE")).toHaveAccessibleName("OE: belum ada");
    expect(screen.queryByText(/^Tidak ada OE, Form A5/)).not.toBeInTheDocument();
  });
});
