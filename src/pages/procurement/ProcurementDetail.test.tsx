import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { transferableAbortController } from "node:util";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTestApplication as createApplication } from "../../testing/application";
import { createDriveBatch } from "../../modules/documents/domain/drive-batch";
import type { FolderFile } from "../../modules/documents/domain/folder";
import { folderPreview } from "../../modules/documents/domain/folder-preview";
import { ApplicationProviders } from "../../app/providers/ApplicationProviders";
import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { ToastProvider } from "../../shared/ui/toast-provider";
import { ProcurementDetail } from "./ProcurementDetail";
import { highlightMs } from "./ProcurementDetailView";
import { VendorDocuments } from "./VendorDocuments";

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("AbortController", transferableAbortController().constructor);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup(url: string, prepare?: (application: ReturnType<typeof createApplication>) => void) {
  const runtime = createLocalRuntime(true, true);
  const router = createMemoryRouter(
    [
      { path: "/pengadaan/:id", element: <ProcurementDetail /> },
      { path: "/pengadaan/:id/vendor/:vendorId", element: <VendorDocuments /> },
      { path: "/what-if/:id", element: <h1>Simulasi What-if</h1> },
    ],
    { initialEntries: [url] },
  );
  const application = createApplication(runtime);
  prepare?.(application);
  render(
    <ApplicationProviders application={application}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </ApplicationProviders>,
  );
  return { runtime, router, application };
}

const stages = () => within(screen.getByRole("navigation", { name: "Tahap Kerja" }));
const stage = (name: RegExp) => stages().getByRole("link", { name });

it("opens on Dokumen without a tab and lists the Tahap Kerja with their status", async () => {
  setup("/pengadaan/proc-genset");
  expect(await screen.findByRole("heading", { name: "Dokumen", level: 2 })).toBeInTheDocument();
  expect(stages().getByText("Siapkan")).toBeInTheDocument();
  expect(stages().getByText("Evaluasi")).toBeInTheDocument();
  expect(stage(/^Dokumen/)).toHaveAttribute("aria-current", "step");
  expect(stage(/^HEA/)).not.toHaveAttribute("aria-current");
  expect(stage(/^HEA/)).toHaveAccessibleName("HEA Hasil lengkap");
  expect(stage(/^Harga Timpang/)).toHaveAccessibleName("Harga Timpang Butuh OE terkonfirmasi");
  expect(screen.getByRole("tab", { name: "Link Google Drive" })).toBeInTheDocument();
  expect(screen.queryByRole("group", { name: "Pilih modul evaluasi" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Evaluasi" })).not.toBeInTheDocument();
});

it("keeps every workspace action on Dokumen, reached through the retired ringkasan tab", async () => {
  const { runtime, router } = setup("/pengadaan/proc-pipa-penyalur?tab=ringkasan&hasil=kept");
  await waitFor(() => expect(router.state.location.search).toBe("?tab=dokumen&hasil=kept"));
  expect(stage(/^Dokumen/)).toHaveAttribute("aria-current", "step");
  expect(screen.queryByRole("heading", { name: "Identitas pengadaan" })).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Owner Estimate (OE)" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Preferensi pengadaan" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Tabel" }));
  fireEvent.click(screen.getByRole("button", { name: "Tambah vendor" }));
  const upload = within(screen.getByRole("dialog", { name: "Tambah vendor" }));
  expect(
    upload.getByText("Unggah satu atau beberapa PDF Form A5. Setiap file mewakili satu vendor."),
  ).toBeInTheDocument();
  expect(upload.getByLabelText("Pilih Form A5 vendor")).toHaveAttribute("multiple");
  fireEvent.click(upload.getByRole("button", { name: "Isi nama vendor secara manual" }));
  fireEvent.change(screen.getByLabelText("Nama badan usaha"), {
    target: { value: "Vendor Gabungan" },
  });
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Tambah vendor" }),
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(
    within(screen.getByRole("table", { name: "vendor" })).getByRole("link", {
      name: "Vendor Gabungan · Buka dokumen",
    }),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Tabel" })).toHaveAttribute("aria-pressed", "true");
  expect(
    runtime.procurement.queries
      .getSnapshot()
      .vendors.some((vendor) => vendor.name === "Vendor Gabungan"),
  ).toBe(true);
});

it("opens each stage named in the address", async () => {
  const { router } = setup("/pengadaan/proc-pipa-penyalur?tab=hea");
  expect(await screen.findByRole("heading", { name: "HEA", level: 2 })).toBeInTheDocument();
  expect(stage(/^HEA/)).toHaveAttribute("aria-current", "step");
  expect(screen.getByRole("heading", { name: "Preferensi pengadaan" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Owner Estimate (OE)" })).not.toBeInTheDocument();
  await act(() => router.navigate("/pengadaan/proc-pipa-penyalur?tab=harga"));
  expect(screen.getByRole("heading", { name: "Harga Timpang", level: 2 })).toBeInTheDocument();
  expect(stage(/^Harga Timpang/)).toHaveAttribute("aria-current", "step");
  expect(screen.getByRole("combobox", { name: "Vendor Harga Timpang" })).toBeInTheDocument();
  await act(() => router.navigate("/pengadaan/proc-pipa-penyalur?tab=dokumen"));
  expect(screen.getByRole("heading", { name: "Dokumen", level: 2 })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Owner Estimate (OE)" })).toBeInTheDocument();
  await act(() => router.navigate("/pengadaan/proc-pipa-penyalur?tab=tidak-dikenal"));
  expect(screen.getByRole("heading", { name: "Dokumen", level: 2 })).toBeInTheDocument();
});

it("adds a history entry for each stage chosen and keeps the document source", async () => {
  const { router } = setup(
    "/pengadaan/proc-pipa-penyalur?sumber=manual&vendor=vendor-tanjung-arus",
  );
  expect(await screen.findByRole("dialog", { name: "Pilih Dokumen" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Tutup dokumen vendor" }));
  await waitFor(() => expect(router.state.location.search).toBe("?sumber=manual"));
  fireEvent.click(stage(/^HEA/));
  await waitFor(() => expect(router.state.location.search).toBe("?tab=hea&sumber=manual"));
  expect(router.state.historyAction).toBe("PUSH");
  fireEvent.click(stage(/^Harga Timpang/));
  await waitFor(() => expect(router.state.location.search).toBe("?tab=harga&sumber=manual"));
  await act(() => router.navigate(-1));
  expect(screen.getByRole("heading", { name: "HEA", level: 2 })).toBeInTheDocument();
  fireEvent.click(stage(/^Dokumen/));
  await waitFor(() => expect(router.state.location.search).toBe("?tab=dokumen&sumber=manual"));
  expect(screen.getByRole("tab", { name: "Unggah manual" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

it("moves to the stage before and after from below the stage, without locking", async () => {
  const { router } = setup("/pengadaan/proc-tank");
  const steps = () => screen.getByRole("heading", { name: /^(Dokumen|HEA|Harga Timpang)$/ });
  expect(await screen.findByRole("link", { name: "HEA" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Dokumen" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "HEA" }));
  await waitFor(() => expect(router.state.location.search).toBe("?tab=hea"));
  await waitFor(() => expect(steps()).toHaveFocus());
  expect(steps()).toHaveTextContent("HEA");
  expect(screen.getByRole("link", { name: "Dokumen" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "Harga Timpang" }));
  await waitFor(() => expect(router.state.location.search).toBe("?tab=harga"));
  expect(screen.getByRole("link", { name: "HEA" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Dokumen" })).not.toBeInTheDocument();
  for (const button of screen.getAllByRole("link", { name: /^(Dokumen|HEA|Harga Timpang)$/ }))
    expect(button).not.toHaveClass("primary");
});

it("opens a locked HEA and Harga Timpang with their condition and a way to Dokumen", async () => {
  const { router } = setup("/pengadaan/proc-tank?tab=hea");
  expect(stage(/^HEA/)).toHaveAccessibleName("HEA Butuh Form A5 terkonfirmasi");
  const heading = await screen.findByRole("heading", { name: "HEA", level: 2 });
  const content = within(heading.closest("section")!);
  // The condition is named in the column only, not again beside the title.
  const titleRow = () => within(screen.getByRole("heading", { level: 2 }).parentElement!);
  expect(titleRow().queryByText("Butuh Form A5 terkonfirmasi")).toBeNull();
  expect(content.getByText("HEA belum dapat dihitung")).toBeInTheDocument();
  await act(() => router.navigate("/pengadaan/proc-tank?tab=harga"));
  expect(screen.getByRole("heading", { name: "Harga Timpang", level: 2 })).toBeInTheDocument();
  expect(stage(/^Harga Timpang/)).toHaveAccessibleName("Harga Timpang Butuh OE terkonfirmasi");
  expect(titleRow().queryByText("Butuh OE terkonfirmasi")).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: "Buka Dokumen" }));
  await waitFor(() => expect(router.state.location.search).toBe("?tab=dokumen"));
  expect(screen.getByRole("tab", { name: "Link Google Drive" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Buka Dokumen" })).not.toBeInTheDocument();
});

it("keeps the selected HEA result when the retired results tab opens HEA", async () => {
  const result = createLocalRuntime(true, true)
    .evaluations.queries.getSnapshot()
    .snapshots.find((s) => s.procurementId === "proc-pipa-penyalur" && s.module === "HEA")!.id;
  const { router, runtime } = setup(`/pengadaan/proc-pipa-penyalur?tab=riwayat&hasil=${result}`);
  const before = runtime.evaluations.queries.getSnapshot().snapshots;
  await waitFor(() => expect(router.state.location.search).toBe(`?tab=hea&hasil=${result}`));
  expect(stage(/^HEA/)).toHaveAttribute("aria-current", "step");
  expect(screen.queryByText("Hasil & jejak sumber")).not.toBeInTheDocument();
  expect(screen.queryByText("Hasil evaluasi tersimpan")).not.toBeInTheDocument();
  expect(runtime.evaluations.queries.getSnapshot().snapshots).toEqual(before);
});

it("keeps the Harga Timpang vendor out of the vendor document dialog", async () => {
  setup("/pengadaan/proc-pipa-penyalur?tab=harga&vendor=vendor-tanjung-arus");
  expect(
    await screen.findByRole("heading", { name: "Harga Timpang", level: 2 }),
  ).toBeInTheDocument();
  expect(screen.queryByRole("dialog", { name: "Pilih Dokumen" })).not.toBeInTheDocument();
  expect(screen.getByText("PT Tanjung Arus Pipindo", { selector: "strong" })).toBeInTheDocument();
});

it("opens the vendor documents on Dokumen from a vendor link", async () => {
  const { router } = setup("/pengadaan/proc-pipa-penyalur/vendor/vendor-tanjung-arus");
  expect(await screen.findByRole("dialog", { name: "Pilih Dokumen" })).toBeInTheDocument();
  expect(router.state.location.search).toBe("?tab=dokumen&vendor=vendor-tanjung-arus");
  fireEvent.click(screen.getByRole("button", { name: "Tutup dokumen vendor" }));
  await waitFor(() => expect(router.state.location.search).toBe("?tab=dokumen"));
  expect(stage(/^Dokumen/)).toHaveAttribute("aria-current", "step");
});

it("opens at the top, even when the address points at the evaluation", async () => {
  const scroll = vi.fn();
  HTMLElement.prototype.scrollIntoView = scroll;
  setup("/pengadaan/proc-pipa-penyalur?tab=harga");
  expect(
    await screen.findByRole("heading", { name: "Harga Timpang", level: 2 }),
  ).toBeInTheDocument();
  await new Promise((resolve) => setTimeout(resolve, 40));
  expect(scroll).not.toHaveBeenCalled();
  expect(screen.getByRole("heading", { name: "Harga Timpang", level: 2 })).not.toHaveFocus();
});

it("opens on the Drive tab, whether the Pengadaan is empty or already has documents", async () => {
  setup("/pengadaan/proc-tank");
  expect(await screen.findByRole("tab", { name: "Link Google Drive" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  cleanup();
  setup("/pengadaan/proc-pipa-penyalur");
  expect(await screen.findByRole("tab", { name: "Link Google Drive" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(screen.getByRole("textbox", { name: "Link Google Drive" })).toHaveAttribute(
    "placeholder",
    "Tempel link folder Google Drive yang berisi OE, Rincian Penawaran, dan Form A5",
  );
});

it("shows no empty OE and Vendor cards on the Drive tab until the Pengadaan has a document", async () => {
  const { router } = setup("/pengadaan/proc-tank");
  expect(await screen.findByRole("tab", { name: "Link Google Drive" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(screen.queryByRole("heading", { name: /Owner Estimate/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Identitas & vendor" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "Unggah manual" }));
  await waitFor(() => expect(router.state.location.search).toBe("?sumber=manual"));
  expect(screen.getByRole("heading", { name: /Owner Estimate/ })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Identitas & vendor" })).toBeInTheDocument();
});

it("keeps the documents below the Drive tab once the Pengadaan has them", async () => {
  setup("/pengadaan/proc-pipa-penyalur");
  expect(await screen.findByRole("heading", { name: "Owner Estimate (OE)" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Identitas & vendor" })).toBeInTheDocument();
});

it("offers OE Workspace beside the OE upload of a Pengadaan without an OE", () => {
  setup("/pengadaan/proc-tank?sumber=manual");
  expect(screen.getByRole("heading", { name: "Unggah Owner Estimate (OE)" })).toBeInTheDocument();
  expect(screen.getByLabelText("Pilih berkas dokumen")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Susun di OE Workspace" })).toHaveAttribute(
    "href",
    "/bank/workspace/proc-tank",
  );
});

it("closes the OE upload while OE Workspace has a Draft, and opens it again once deleted", async () => {
  const { application } = setup("/pengadaan/proc-tank");
  const bank = application.historicalPrices.commands;
  await act(() =>
    bank.saveWorkspaceDraft("proc-tank", [
      { id: "g1", kind: "group", description: "PERSIAPAN", children: [] },
    ]),
  );
  // Shown on Drive too: the Draft is the OE of the Pengadaan.
  expect(screen.getByRole("heading", { name: "Owner Estimate (OE)" })).toBeInTheDocument();
  expect(screen.getByText("OE sedang disusun di OE Workspace")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Lanjutkan" })).toHaveAttribute(
    "href",
    "/bank/workspace/proc-tank",
  );
  expect(screen.queryByLabelText("Pilih berkas dokumen")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Susun di OE Workspace" })).not.toBeInTheDocument();

  await act(() => bank.discardWorkspaceDraft("proc-tank"));
  fireEvent.click(screen.getByRole("tab", { name: /manual/i }));
  expect(await screen.findByLabelText("Pilih berkas dokumen")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Susun di OE Workspace" })).toBeInTheDocument();
  expect(screen.queryByText("OE sedang disusun di OE Workspace")).not.toBeInTheDocument();
});

it("shows an uploaded OE as before, without OE Workspace", () => {
  setup("/pengadaan/proc-pipa-penyalur");
  expect(screen.getByRole("heading", { name: "Owner Estimate (OE)" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ganti OE" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Susun di OE Workspace" })).not.toBeInTheDocument();
  expect(screen.queryByText("OE sedang disusun di OE Workspace")).not.toBeInTheDocument();
});

it("shows the OE and Vendor rows under Dokumen and lights up their card without scrolling", async () => {
  const scroll = vi.fn();
  HTMLElement.prototype.scrollIntoView = scroll;
  // Beside the column the page never moves, even for a card out of sight (jsdom has no layout).
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const { router } = setup("/pengadaan/proc-genset?tab=hea");
    await screen.findByRole("heading", { name: "HEA", level: 2 });
    const rows = within(stages().getByRole("list", { name: "Dokumen" }));
    expect(rows.getByRole("link", { name: "OE Belum ada" })).toBeInTheDocument();
    expect(rows.getByRole("link", { name: "Vendor Dokumen kurang" })).toBeInTheDocument();
    fireEvent.click(rows.getByRole("link", { name: "Vendor Dokumen kurang" }));
    expect(await screen.findByRole("heading", { name: "Dokumen", level: 2 })).toBeInTheDocument();
    expect(router.state.location.search).toBe("?tab=dokumen");
    const vendors = await waitFor(() => {
      const lit = document.querySelector<HTMLElement>("[data-highlight]");
      expect(lit).not.toBeNull();
      return lit!;
    });
    expect(
      within(vendors).getByRole("heading", { name: "Identitas & vendor" }),
    ).toBeInTheDocument();
    expect(vendors).toHaveFocus();
    fireEvent.click(rows.getByRole("link", { name: "OE Belum ada" }));
    const oe = await waitFor(() => {
      const lit = document.querySelector<HTMLElement>("[data-highlight]");
      expect(lit).not.toBe(vendors);
      return lit!;
    });
    expect(
      within(oe).getByRole("heading", { name: "Unggah Owner Estimate (OE)" }),
    ).toBeInTheDocument();
    expect(oe).toHaveFocus();
    expect(vendors).not.toHaveAttribute("data-highlight");
    expect(scroll).not.toHaveBeenCalled();
    // The light goes out by itself.
    act(() => vi.advanceTimersByTime(highlightMs));
    expect(oe).not.toHaveAttribute("data-highlight");
  } finally {
    vi.useRealTimers();
    vi.restoreAllMocks();
  }
});

it("fills the OE and Vendor rows from one Folder Pengadaan link", async () => {
  const { runtime } = setup("/pengadaan/proc-genset?tab=dokumen&sumber=manual");
  await screen.findByRole("heading", { name: "Dokumen", level: 2 });
  const file = (id: string, patch: Partial<FolderFile>): FolderFile => ({
    id,
    name: `${id}.xlsx`,
    format: "XLSX",
    byteSize: 100,
    version: "1",
    role: "VENDOR_BID",
    vendorName: null,
    problem: null,
    alreadyPresent: false,
    sourceUrl: `/files/${id}`,
    ...patch,
  });
  const unread = file("oe", { role: "OE", notRead: true });
  const offers = [
    file("rp-daya", { vendorName: "PT Daya Lentera Kencana" }),
    file("rp-rimba", { vendorName: "PT Rimba Arus Elektrindo" }),
  ];
  const taken = folderPreview(offers);
  act(() =>
    runtime.folders.batches.replace({
      batches: [
        createDriveBatch({
          id: "batch",
          procurementId: "proc-genset",
          folder: { id: "folder", name: "Genset", url: "https://drive.google.com/x" },
          // Taken before files that could not be read were left out of a pengambilan.
          preview: { ...taken, oeOptions: [unread], oe: unread, taken: [unread, ...taken.taken] },
          sources: {},
        }),
      ],
    }),
  );
  const rows = within(stages().getByRole("list", { name: "Dokumen" }));
  expect(rows.getByRole("link", { name: "OE Gagal dibaca" })).toBeInTheDocument();
  expect(rows.getByRole("link", { name: "Vendor 2 perlu diperiksa" })).toBeInTheDocument();
  // The chips of the documents taken from the folder open them in the Drive review.
  expect(
    screen.getAllByLabelText("Rincian Penawaran: buka dokumen, perlu diperiksa")[0],
  ).toHaveAttribute("href", "/pengadaan/proc-genset/impor-drive/batch?dokumen=rp-daya");
});

it("links What-if from Hasil to the simulation in the same tab", async () => {
  const { router } = setup("/pengadaan/proc-genset");
  await screen.findByRole("heading", { name: "Dokumen", level: 2 });
  expect(stages().getByText("Hasil")).toBeInTheDocument();
  const whatIf = stage(/^What-if/);
  expect(whatIf).toHaveAccessibleName("What-if Bisa disimulasikan");
  expect(whatIf).toHaveAttribute("href", "/what-if/proc-genset?dari=pengadaan");
  expect(whatIf).not.toHaveAttribute("target");
  expect(whatIf).not.toHaveAttribute("aria-disabled");
  fireEvent.click(whatIf);
  await waitFor(() => expect(router.state.location.pathname).toBe("/what-if/proc-genset"));
  expect(router.state.location.search).toBe("?dari=pengadaan");
});

it("locks What-if with its condition until the latest Hasil Evaluasi HEA is complete", async () => {
  setup("/pengadaan/proc-tank");
  await screen.findByRole("heading", { name: "Dokumen", level: 2 });
  const locked = () => stages().getByText("What-if").closest("[aria-disabled]")!;
  expect(locked()).toHaveAttribute("aria-disabled", "true");
  expect(locked()).not.toHaveAttribute("href");
  expect(locked()).toHaveAccessibleName("What-if Butuh Hasil Evaluasi HEA");
  cleanup();

  // A newer result without one Vendor's Form A5 is a Peringkat Parsial.
  const genset = setup("/pengadaan/proc-genset");
  await screen.findByRole("heading", { name: "Dokumen", level: 2 });
  await act(async () => {
    const { procurements, documents } = genset.runtime.procurement.queries.getSnapshot();
    const procurement = procurements.find((p) => p.id === "proc-genset")!;
    const forms = documents.filter(
      (d) =>
        d.procurementId === "proc-genset" &&
        d.kind === "FORM_A5" &&
        d.status === "CONFIRMED" &&
        !d.removedAt &&
        !d.supersededBy,
    );
    await genset.application.hea.commands.evaluateWithPreferences({
      procurementId: "proc-genset",
      preferences: procurement.preferences!,
      expectedRevision: procurement.preferenceRevision,
      documentIds: forms.slice(1).map((d) => d.id),
    });
  });
  await waitFor(() => expect(locked()).toHaveAccessibleName("What-if Peringkat Parsial"));
  expect(document.querySelector('a[href^="/what-if/"]')).toBeNull();
});

it("shows the activity of this Pengadaan, newest first, with who and when", async () => {
  const { router, runtime } = setup("/pengadaan/proc-pipa-penyalur?tab=riwayat");
  expect(
    await screen.findByRole("heading", { name: "Riwayat Aktivitas", level: 2 }),
  ).toBeInTheDocument();
  expect(router.state.location.search).toBe("?tab=riwayat");
  expect(stage(/^Riwayat Aktivitas/)).toHaveAttribute("aria-current", "step");
  expect(stage(/^Dokumen/)).not.toHaveAttribute("aria-current");
  const content = within(
    screen.getByRole("heading", { name: "Riwayat Aktivitas" }).closest("section")!,
  );
  const events = runtime.procurement.queries
    .getSnapshot()
    .events.filter((e) => e.procurementId === "proc-pipa-penyalur")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const items = content.getAllByRole("listitem");
  expect(items).toHaveLength(events.length);
  expect(items[0]).toHaveTextContent(events[0].summary);
  expect(items[0]).toHaveTextContent(events[0].actor!.name);
  expect(within(items[0]).getByRole("time")).toHaveAttribute("datetime", events[0].createdAt);
  expect(content.queryByText("Evaluasi historis selesai")).not.toBeInTheDocument();
  expect(content.getByRole("link", { name: "Semua" })).toHaveAttribute("href", "/riwayat");
  // Riwayat Aktivitas sits apart from Dokumen → HEA → Harga Timpang.
  expect(content.queryByRole("link", { name: /^(Dokumen|HEA|Harga Timpang)$/ })).toBeNull();
  fireEvent.click(stage(/^HEA/));
  await waitFor(() => expect(router.state.location.search).toBe("?tab=hea"));
  expect(router.state.historyAction).toBe("PUSH");
});

it("keeps Bank Data OE out of the Tahap Kerja", async () => {
  setup("/pengadaan/proc-genset");
  await screen.findByRole("heading", { name: "Dokumen", level: 2 });
  expect(stages().queryByText(/Bank Data OE/)).not.toBeInTheDocument();
});

const beritaAcara = () => stages().getByRole("button", { name: /^Berita Acara/ });

it("downloads the Berita Acara from Hasil once at a time", async () => {
  let finish: () => void = () => {};
  const download = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  setup("/pengadaan/proc-genset", ({ evaluations }) => {
    vi.spyOn(evaluations.commands, "downloadBeritaAcara").mockImplementation(download);
  });
  await screen.findByRole("heading", { name: "Dokumen", level: 2 });
  // Below What-if in Hasil.
  const items = within(stages().getByText("Hasil").parentElement!).getAllByRole("listitem");
  expect(items.map((item) => item.textContent)).toEqual([
    expect.stringMatching(/^What-if/),
    expect.stringMatching(/^Berita Acara/),
  ]);
  expect(beritaAcara()).toHaveAccessibleName("Berita Acara Siap diunduh");
  expect(beritaAcara()).toBeEnabled();
  fireEvent.click(beritaAcara());
  expect(beritaAcara()).toHaveAccessibleName("Berita Acara Sedang dibuat…");
  expect(beritaAcara()).toHaveAttribute("aria-busy", "true");
  fireEvent.click(beritaAcara());
  expect(download).toHaveBeenCalledTimes(1);
  expect(download).toHaveBeenCalledWith("proc-genset");
  await act(async () => finish());
  expect(beritaAcara()).toHaveAccessibleName("Berita Acara Siap diunduh");
  expect(beritaAcara()).not.toHaveAttribute("aria-busy");
});

it("says why a Berita Acara could not be made, and lets it be tried again", async () => {
  setup("/pengadaan/proc-genset", ({ evaluations }) => {
    vi.spyOn(evaluations.commands, "downloadBeritaAcara").mockRejectedValue(
      new Error("Berita Acara belum dapat dibuat. Coba kembali."),
    );
  });
  await screen.findByRole("heading", { name: "Dokumen", level: 2 });
  fireEvent.click(beritaAcara());
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Berita Acara belum dapat dibuat. Coba kembali.",
  );
  expect(beritaAcara()).toBeEnabled();
});

it("locks Berita Acara with its condition until the latest Hasil Evaluasi HEA is complete", async () => {
  setup("/pengadaan/proc-tank");
  await screen.findByRole("heading", { name: "Dokumen", level: 2 });
  expect(beritaAcara()).toBeDisabled();
  expect(beritaAcara()).toHaveAttribute("aria-disabled", "true");
  expect(beritaAcara()).toHaveAccessibleName("Berita Acara Butuh Hasil Evaluasi HEA");
});

it("locks What-if when the What-if page cannot start from the complete result", async () => {
  setup("/pengadaan/proc-genset", ({ hea }) => {
    const entries = hea.commands.whatIf.entries;
    // The saved inputs of the result cannot be read: What-if refuses it, as its page does.
    vi.spyOn(hea.commands.whatIf, "entries").mockImplementation((procurements, snapshots) =>
      entries(procurements, snapshots).map((entry) =>
        entry.procurement.id === "proc-genset"
          ? { procurement: entry.procurement, status: "none" }
          : entry,
      ),
    );
  });
  await screen.findByRole("heading", { name: "Dokumen", level: 2 });
  expect(stage(/^HEA/)).toHaveAccessibleName("HEA Hasil lengkap");
  const locked = stages().getByText("What-if").closest("[aria-disabled]")!;
  expect(locked).toHaveAccessibleName("What-if Butuh Hasil Evaluasi HEA");
  expect(document.querySelector('a[href^="/what-if/"]')).toBeNull();
});

/** A viewport below 1024 px, as the media query of the drawer sees it. */
const narrowViewport = () =>
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query === "(max-width: 1023px)",
      addEventListener() {},
      removeEventListener() {},
    })),
  );

it("puts the Tahap Kerja in a drawer below 1024 px and returns to its button", async () => {
  narrowViewport();
  const { router } = setup("/pengadaan/proc-genset");
  await screen.findByRole("heading", { name: "Dokumen", level: 2 });
  expect(screen.queryByRole("navigation", { name: "Tahap Kerja" })).not.toBeInTheDocument();
  const trigger = screen.getByRole("button", { name: "Tahap: Dokumen" });
  fireEvent.click(trigger);
  const drawer = within(await screen.findByRole("dialog", { name: "Tahap Kerja" }));
  const rail = within(drawer.getByRole("navigation", { name: "Tahap Kerja" }));
  expect(rail.getByRole("link", { name: /^Dokumen/ })).toHaveAttribute("aria-current", "step");
  expect(rail.getByRole("link", { name: "HEA Hasil lengkap" })).toBeInTheDocument();
  expect(rail.getByRole("list", { name: "Dokumen" })).toBeInTheDocument();
  expect(rail.getByRole("link", { name: /^What-if/ })).toHaveAttribute(
    "href",
    "/what-if/proc-genset?dari=pengadaan",
  );
  expect(rail.getByRole("button", { name: "Berita Acara Siap diunduh" })).toBeEnabled();
  expect(rail.getByRole("link", { name: "Riwayat Aktivitas" })).toBeInTheDocument();
  fireEvent.click(rail.getByRole("link", { name: "HEA Hasil lengkap" }));
  await waitFor(() => expect(router.state.location.search).toBe("?tab=hea"));
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Tahap Kerja" })).not.toBeInTheDocument(),
  );
  const changed = screen.getByRole("button", { name: "Tahap: HEA" });
  await waitFor(() => expect(changed).toHaveFocus());
  fireEvent.click(changed);
  const again = within(await screen.findByRole("dialog", { name: "Tahap Kerja" }));
  fireEvent.click(again.getByRole("link", { name: "Riwayat Aktivitas" }));
  await waitFor(() => expect(router.state.location.search).toBe("?tab=riwayat"));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Tahap: Riwayat Aktivitas" })).toHaveFocus(),
  );
});

it("closes the drawer on Escape and on an OE row, which lights up its card", async () => {
  narrowViewport();
  const scroll = vi.fn();
  HTMLElement.prototype.scrollIntoView = scroll;
  const { router } = setup("/pengadaan/proc-genset?tab=hea");
  await screen.findByRole("heading", { name: "HEA", level: 2 });
  const trigger = screen.getByRole("button", { name: "Tahap: HEA" });
  fireEvent.click(trigger);
  const dialog = await screen.findByRole("dialog", { name: "Tahap Kerja" });
  fireEvent.keyDown(dialog, { key: "Escape" });
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Tahap Kerja" })).not.toBeInTheDocument(),
  );
  expect(trigger).toHaveFocus();
  fireEvent.click(trigger);
  const rows = within(
    within(await screen.findByRole("dialog", { name: "Tahap Kerja" })).getByRole("list", {
      name: "Dokumen",
    }),
  );
  // On a phone the card lies wholly below the screen: it comes just into view, and lights up.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, window.innerHeight + 400, 360, 300),
  );
  fireEvent.click(rows.getByRole("link", { name: "OE Belum ada" }));
  await waitFor(() => expect(router.state.location.search).toBe("?tab=dokumen"));
  await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
  expect(scroll).toHaveBeenCalledWith({ block: "nearest" });
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Tahap Kerja" })).not.toBeInTheDocument(),
  );
  const oe = scroll.mock.contexts[0] as HTMLElement;
  expect(
    within(oe).getByRole("heading", { name: "Unggah Owner Estimate (OE)" }),
  ).toBeInTheDocument();
  expect(oe).toHaveAttribute("data-highlight");
  expect(oe).toHaveFocus();
});
