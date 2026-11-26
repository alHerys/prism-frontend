import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { transferableAbortController } from "node:util";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTestApplication as createApplication } from "../../testing/application";
import { ApplicationProviders } from "../../app/providers/ApplicationProviders";
import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { ToastProvider } from "../../shared/ui/toast-provider";
import { ProcurementDetail } from "./ProcurementDetail";
import { VendorDocuments } from "./VendorDocuments";

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("AbortController", transferableAbortController().constructor);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(url: string) {
  const runtime = createLocalRuntime(true, true);
  const router = createMemoryRouter(
    [
      { path: "/pengadaan/:id", element: <ProcurementDetail /> },
      { path: "/pengadaan/:id/vendor/:vendorId", element: <VendorDocuments /> },
    ],
    { initialEntries: [url] },
  );
  const application = createApplication(runtime);
  render(
    <ApplicationProviders application={application}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </ApplicationProviders>,
  );
  return { runtime, router, application };
}

it("redirects the retired document stage while preserving parameters and all workspace actions", async () => {
  const { runtime, router } = setup("/pengadaan/proc-pipa-penyalur?tab=dokumen&hasil=kept");
  await waitFor(() => expect(router.state.location.search).toBe("?tab=ringkasan&hasil=kept"));
  expect(screen.queryByRole("heading", { name: "Identitas pengadaan" })).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Owner Estimate (OE)" })).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "Tahap pengadaan" })).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Evaluasi" })).toBeInTheDocument();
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

it("shows the OE, vendors and evaluation together on one page", async () => {
  const { router } = setup("/pengadaan/proc-pipa-penyalur?tab=ringkasan");
  fireEvent.click(screen.getByRole("link", { name: "PT Tanjung Arus Pipindo · Buka dokumen" }));
  expect(await screen.findByRole("dialog", { name: "Pilih Dokumen" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Tutup dokumen vendor" }));
  await waitFor(() => expect(router.state.location.search).toBe("?tab=ringkasan"));
  expect(screen.queryByRole("heading", { name: "Identitas pengadaan" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "HEA" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("heading", { name: "Preferensi pengadaan" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Owner Estimate (OE)" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Harga Timpang" }));
  await waitFor(() => expect(router.state.location.search).toBe("?tab=harga"));
  expect(screen.getByRole("heading", { name: "Owner Estimate (OE)" })).toBeInTheDocument();
  expect(screen.queryByText("Unggah & verifikasi")).not.toBeInTheDocument();
});

it("redirects the retired results stage to evaluation without losing the selected snapshot", async () => {
  const result = createLocalRuntime(true, true)
    .evaluations.queries.getSnapshot()
    .snapshots.find((s) => s.procurementId === "proc-pipa-penyalur" && s.module === "HEA")!.id;
  const { router, runtime } = setup(`/pengadaan/proc-pipa-penyalur?tab=riwayat&hasil=${result}`);
  const before = runtime.evaluations.queries.getSnapshot().snapshots;
  await waitFor(() => expect(router.state.location.search).toBe(`?tab=hea&hasil=${result}`));
  expect(screen.getByRole("button", { name: "HEA" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByText("Hasil & jejak sumber")).not.toBeInTheDocument();
  expect(screen.queryByText("Hasil evaluasi tersimpan")).not.toBeInTheDocument();
  expect(runtime.evaluations.queries.getSnapshot().snapshots).toEqual(before);
});

it("keeps the Harga Timpang vendor out of the vendor document dialog", async () => {
  setup("/pengadaan/proc-pipa-penyalur?tab=harga&vendor=vendor-tanjung-arus");
  expect(await screen.findByRole("button", { name: "Harga Timpang" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.queryByRole("dialog", { name: "Pilih Dokumen" })).not.toBeInTheDocument();
});

it("opens at the top, even when the address points at the evaluation", async () => {
  const scroll = vi.fn();
  HTMLElement.prototype.scrollIntoView = scroll;
  setup("/pengadaan/proc-pipa-penyalur?tab=harga");
  expect(await screen.findByRole("button", { name: "Harga Timpang" })).toBeInTheDocument();
  await new Promise((resolve) => setTimeout(resolve, 40));
  expect(scroll).not.toHaveBeenCalled();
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
