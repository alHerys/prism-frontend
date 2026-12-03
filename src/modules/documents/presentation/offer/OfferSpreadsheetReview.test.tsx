import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { transferableAbortController } from "node:util";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createLocalRuntime } from "../../../../infrastructure/local/runtime";
import { createTestApplication as createApplication } from "../../../../testing/application";
import { ApplicationProviders } from "../../../../app/providers/ApplicationProviders";
import { ToastProvider } from "../../../../shared/ui/toast-provider";
import { Review } from "../Review";
const PROCUREMENT = "proc-dermaga";
beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("AbortController", transferableAbortController().constructor);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const LABEL = { code: "MATERIAL_AMOUNT", reason: "Volume × harga Material ≠ jumlah" };
const SHEET_WARNING = "Total akhir tidak sama dengan jumlah Kelompok Pekerjaan.";
/** The offer as the server's reader checked it: a label on row 15 and a sheet warning. */
const labelled: Parameters<typeof createLocalRuntime>[3] = (services, store) => {
  const offer = store.state.documents.find(
    (d) => d.vendorId === "vendor-karang-bahari" && d.kind === "OFFER",
  )!;
  const table = offer.offerSpreadsheet!.candidate;
  table.rows.find((row) => row.sourceRow === 15)!.checks = [LABEL];
  table.warnings = [SHEET_WARNING];
  return services;
};
function setup(configure?: Parameters<typeof createLocalRuntime>[3]) {
  const runtime = createLocalRuntime(true, true, undefined, configure);
  const app = createApplication(runtime);
  const offer = runtime.documents.queries
    .getSnapshot()
    .documents.find(
      (d) =>
        d.procurementId === PROCUREMENT &&
        d.vendorId === "vendor-karang-bahari" &&
        d.kind === "OFFER",
    )!;
  const review = `/pengadaan/${PROCUREMENT}/review/${offer.id}`;
  const router = createMemoryRouter(
    [
      { path: "/pengadaan/:id/review/:documentId", element: <Review /> },
      { path: "/pengadaan/:id", element: <h1>Dokumen vendor</h1> },
    ],
    { initialEntries: [`/pengadaan/${PROCUREMENT}`, review], initialIndex: 1 },
  );
  render(
    <ApplicationProviders application={app}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </ApplicationProviders>,
  );
  return { runtime, app, router, offer, review };
}
const tree = () => screen.getByRole("tree", { name: "Daftar item" });
const row = (sourceRow = 15) =>
  tree().querySelector<HTMLElement>(`[data-source-row="${sourceRow}"]`);
const cell = (field = "material", sourceRow = 15) =>
  row(sourceRow)!.querySelector<HTMLElement>(`[data-field="${field}"]`)!;
const box = () => screen.getByLabelText("Jumlah Harga Material 1.1.3");
const change = (value: string) => fireEvent.change(box(), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
it("shows the reader's labels and sheet warning, narrows to Perlu dicek, and still confirms", async () => {
  const { runtime, offer } = setup(labelled);
  expect(screen.getByText(SHEET_WARNING)).toBeVisible();
  expect(within(row()!).getByText(LABEL.reason)).toBeVisible();
  const items = () => screen.getAllByRole("treeitem").length;
  const all = items();

  click("Perlu dicek 1");
  expect(screen.getByRole("button", { name: "Perlu dicek 1" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(row()).toBeInTheDocument();
  expect(items()).toBeLessThan(all);
  expect(row(16)).toBeNull();
  // The subtotal of the Bab shown stays with it; other subtotals and the total do not.
  expect(row(23)).toBeInTheDocument();
  expect(row(49)).toBeNull();
  expect(row(77)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Semua \d+$/ }));
  expect(items()).toBe(all);

  // The labels stay in Mode Edit.
  click("Edit Penawaran");
  expect(within(row()!).getByText(LABEL.reason)).toBeVisible();
  click("Keluar Mode Edit");

  // A label does not hold up the confirmation, and stays with the table.
  click("Konfirmasi");
  await waitFor(() =>
    expect(
      runtime.documents.queries.getSnapshot().documents.find((d) => d.id === offer.id)!.status,
    ).toBe("CONFIRMED"),
  );
  const kept = runtime.documents.queries
    .getSnapshot()
    .documents.find((d) => d.id === offer.id)!.offerSpreadsheet!;
  expect(kept.reviewed!.rows.find((line) => line.sourceRow === 15)!.checks).toEqual([LABEL]);
});
it("starts read-only on the uraian tree, with subtotals and total but without signature lines, and keeps legacy pairing URLs on the spreadsheet", async () => {
  const { router, review } = setup();
  expect(tree().querySelector("input,textarea")).toBeNull();
  expect(cell()).toHaveTextContent("Rp19.260.000");
  expect(cell("material", 12)).toHaveTextContent("—");
  expect(cell("services", 23)).toHaveTextContent("Rp534.548.000");
  expect(cell("material", 77)).toHaveTextContent("Rp2.526.485.000");
  expect(row(78)).toBeNull();
  expect(screen.queryByRole("button", { name: "Periksa Pasangan Harga" })).not.toBeInTheDocument();
  expect(document.querySelector(".oe-review-title p")).toHaveTextContent(
    /^Penawaran-Karang-Bahari-Wiratama\.xlsx$/,
  );
  await act(() => router.navigate(`${review}?view=pairs`));
  expect(tree()).toBeVisible();
  expect(screen.queryByLabelText("Kelompok harga yang digunakan")).not.toBeInTheDocument();
});
it("retains failed saves, handles invalid hidden cells and keeps stored evaluation data untouched", async () => {
  const { runtime, app, offer } = setup();
  const before = structuredClone(offer);
  vi.spyOn(app.documents.commands, "saveAndConfirmOfferSpreadsheet").mockRejectedValueOnce(
    new Error("Revisi berubah"),
  );
  click("Edit Penawaran");
  change("-1");
  fireEvent.change(screen.getByRole("textbox", { name: "Cari item" }), {
    target: { value: "tidak ada" },
  });
  click("Simpan Perubahan");
  await waitFor(() => expect(screen.getByLabelText("Jumlah Harga Material 1.1.3")).toHaveFocus());
  expect(box()).toHaveAttribute("aria-invalid", "true");
  change("300.000,123456789");
  click("Simpan Perubahan");
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Revisi berubah"));
  expect(cell()).toHaveAttribute("data-changed", "true");
  expect(runtime.documents.queries.getSnapshot().documents.find((d) => d.id === before.id)).toEqual(
    before,
  );
  click("Simpan Perubahan");
  await waitFor(() => expect(screen.getByRole("button", { name: "Edit Penawaran" })).toBeVisible());
  const after = runtime.documents.queries.getSnapshot().documents.find((d) => d.id === before.id)!;
  expect(
    after.offerSpreadsheet?.reviewed?.rows.find((r) => r.sourceRow === 15)?.material.value,
  ).toBe("300000.123456789");
  expect(after.offerSpreadsheet?.candidate).toEqual(before.offerSpreadsheet?.candidate);
  expect(after.pairs).toEqual(before.pairs);
  // Shown in whole Rupiah; the value kept is exact.
  expect(cell()).toHaveTextContent(/^Rp300\.000$/);
});
it("guards browser Back and deletion, then deletes using the revision returned by save", async () => {
  const { router } = setup();
  click("Edit Penawaran");
  change("300.000");
  await act(() => router.navigate(-1));
  const dialog = () => within(screen.getByRole("dialog", { name: "Perubahan belum disimpan" }));
  fireEvent.click(dialog().getByRole("button", { name: "Lanjut Mengedit" }));
  expect(box()).toHaveValue("Rp300.000");
  click("Hapus Rincian Penawaran");
  fireEvent.click(dialog().getByRole("button", { name: "Simpan Perubahan" }));
  await screen.findByRole("dialog", { name: "Hapus Rincian Penawaran?" });
  fireEvent.click(
    within(screen.getByRole("dialog", { name: "Hapus Rincian Penawaran?" })).getByRole("button", {
      name: "Hapus Rincian Penawaran",
    }),
  );
  await screen.findByRole("heading", { name: "Dokumen vendor" });
});
