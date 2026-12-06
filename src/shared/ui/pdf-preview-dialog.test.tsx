import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PdfPreviewDialog } from "./pdf-preview-dialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "pdfViewerEnabled");
});

function later() {
  let finish!: (bytes: Uint8Array) => void;
  const bytes = new Promise<Uint8Array>((resolve) => {
    finish = resolve;
  });
  return { bytes, finish };
}

it("shows Menyiapkan PDF while the PDF is made, then previews it to open or download", async () => {
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:simulasi");
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
  const pdf = later();
  render(
    <PdfPreviewDialog
      title="Hasil Simulasi"
      render={() => pdf.bytes}
      filename="What-if-PGD-001-2026-12-06.pdf"
      onClose={vi.fn()}
    />,
  );
  expect(screen.getByRole("status")).toHaveTextContent("Menyiapkan PDF…");
  await act(async () => {
    pdf.finish(new Uint8Array([1, 2]));
  });
  expect(createObjectURL.mock.calls[0][0].type).toBe("application/pdf");
  expect(screen.getByTitle("PDF Hasil Simulasi")).toHaveAttribute("src", "blob:simulasi#view=FitH");
  const open = screen.getByRole("link", { name: "Buka PDF" });
  expect(open).toHaveAttribute("href", "blob:simulasi");
  expect(open).toHaveAttribute("target", "_blank");
  const download = screen.getByRole("link", { name: "Unduh PDF" });
  expect(download).toHaveAttribute("href", "blob:simulasi");
  expect(download).toHaveAttribute("download", "What-if-PGD-001-2026-12-06.pdf");
});

it("reports a failed PDF and makes it again on Coba lagi", async () => {
  vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:ulang"), revokeObjectURL: vi.fn() });
  const make = vi
    .fn<() => Promise<Uint8Array>>()
    .mockRejectedValueOnce(new Error("Data simulasi tidak lengkap."))
    .mockRejectedValueOnce("bukan Error")
    .mockResolvedValueOnce(new Uint8Array([1]));
  render(
    <PdfPreviewDialog title="Hasil Simulasi" render={make} filename="a.pdf" onClose={vi.fn()} />,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("Data simulasi tidak lengkap.");
  fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("PDF belum dapat dibuat.");
  fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
  expect(await screen.findByTitle("PDF Hasil Simulasi")).toHaveAttribute(
    "src",
    "blob:ulang#view=FitH",
  );
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("releases its blob URL on closing and makes none for a PDF that arrives after closing", async () => {
  const createObjectURL = vi.fn(() => "blob:tutup");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
  const onClose = vi.fn();
  const first = later();
  const view = render(
    <PdfPreviewDialog
      title="Hasil Simulasi"
      render={() => first.bytes}
      filename="a.pdf"
      closeLabel="Tutup pratinjau"
      onClose={onClose}
    />,
  );
  await act(async () => {
    first.finish(new Uint8Array([1]));
  });
  fireEvent.click(screen.getByRole("button", { name: "Tutup pratinjau" }));
  expect(onClose).toHaveBeenCalledTimes(1);
  view.unmount();
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:tutup");
  const late = later();
  const closed = render(
    <PdfPreviewDialog
      title="Hasil Simulasi"
      render={() => late.bytes}
      filename="a.pdf"
      onClose={vi.fn()}
    />,
  );
  closed.unmount();
  await act(async () => {
    late.finish(new Uint8Array([2]));
  });
  expect(createObjectURL).toHaveBeenCalledTimes(1);
});

it("offers Buka PDF and Unduh PDF in place of the preview when the browser shows no PDF", async () => {
  vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:ponsel"), revokeObjectURL: vi.fn() });
  Object.defineProperty(navigator, "pdfViewerEnabled", { value: false, configurable: true });
  render(
    <PdfPreviewDialog
      title="Hasil Simulasi"
      render={async () => new Uint8Array([1])}
      filename="What-if-PGD-001-2026-12-06.pdf"
      onClose={vi.fn()}
    />,
  );
  const open = await screen.findByRole("link", { name: "Buka PDF" });
  expect(open).toHaveAttribute("href", "blob:ponsel");
  expect(screen.getByRole("link", { name: "Unduh PDF" })).toHaveAttribute(
    "download",
    "What-if-PGD-001-2026-12-06.pdf",
  );
  expect(screen.queryByTitle("PDF Hasil Simulasi")).not.toBeInTheDocument();
  expect(document.querySelector("embed")).toBeNull();
});

it("lets the caller put its own download control beside Buka PDF and report its failure", async () => {
  vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:menu"), revokeObjectURL: vi.fn() });
  render(
    <PdfPreviewDialog
      title="Detail"
      render={async () => new Uint8Array([1])}
      filename="Detail-1.pdf"
      preparing="Menyiapkan laporan PDF…"
      frameTitle="PDF detail"
      download={(pdf) => (
        <a href={pdf.url} download={pdf.filename}>
          PDF saja
        </a>
      )}
      actionError="Excel gagal dibuat."
      onClose={vi.fn()}
    />,
  );
  expect(screen.getByRole("status")).toHaveTextContent("Menyiapkan laporan PDF…");
  expect(await screen.findByRole("link", { name: "PDF saja" })).toHaveAttribute(
    "download",
    "Detail-1.pdf",
  );
  expect(screen.queryByRole("link", { name: "Unduh PDF" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Buka PDF" })).toHaveAttribute("href", "blob:menu");
  expect(screen.getByRole("alert")).toHaveTextContent("Excel gagal dibuat.");
  expect(screen.getByTitle("PDF detail")).toHaveAttribute("src", "blob:menu#view=FitH");
});

it("keeps the PDF made on opening when the caller renders again with other content", async () => {
  const createObjectURL = vi.fn(() => "blob:awal");
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
  const later = vi.fn(async () => new Uint8Array([2]));
  const view = render(
    <PdfPreviewDialog
      title="Hasil Simulasi"
      render={async () => new Uint8Array([1])}
      filename="a.pdf"
      onClose={vi.fn()}
    />,
  );
  await screen.findByTitle("PDF Hasil Simulasi");
  view.rerender(
    <PdfPreviewDialog title="Hasil Simulasi" render={later} filename="a.pdf" onClose={vi.fn()} />,
  );
  await act(async () => {});
  expect(screen.getByTitle("PDF Hasil Simulasi")).toHaveAttribute("src", "blob:awal#view=FitH");
  expect(later).not.toHaveBeenCalled();
  expect(createObjectURL).toHaveBeenCalledTimes(1);
});
