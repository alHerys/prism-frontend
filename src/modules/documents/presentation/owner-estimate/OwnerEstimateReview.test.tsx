import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { transferableAbortController } from "node:util";
import { createLocalRuntime } from "../../../../infrastructure/local/runtime";
import { currentOwnerEstimate } from "../../application/queries";
import { createTestApplication as createApplication } from "../../../../testing/application";
import { ApplicationProviders } from "../../../../app/providers/ApplicationProviders";
import { ToastProvider } from "../../../../shared/ui/toast-provider";
import { Review } from "../Review";

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("AbortController", transferableAbortController().constructor);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const PROCUREMENT = "proc-dermaga";
const LABEL = { code: "MATERIAL_AMOUNT", reason: "Volume × harga Material ≠ jumlah" };
const SHEET_WARNING =
  "Berkas memuat lebih dari satu Kelompok Harga. Pastikan kelompok yang dipakai.";
/** The OE as the server's reader checked it: a label on row 32 and a sheet warning. */
const labelled: Parameters<typeof createLocalRuntime>[3] = (services, store) => {
  const record = store.state.documents.find(
    (d) => d.procurementId === PROCUREMENT && d.kind === "OE" && !d.supersededBy && !d.removedAt,
  )!;
  record.ownerEstimate!.candidate.rows.find((row) => row.sourceRow === 32)!.checks = [LABEL];
  // An OE carries its sheet warnings on the document, as the server lists them.
  record.warnings = [SHEET_WARNING];
  return services;
};
function setup(configure?: Parameters<typeof createLocalRuntime>[3]) {
  const runtime = createLocalRuntime(true, true, undefined, configure);
  const application = createApplication(runtime);
  const oe = currentOwnerEstimate(runtime.documents.queries.getSnapshot().documents, PROCUREMENT)!;
  const router = createMemoryRouter(
    [
      { path: "/pengadaan/:id/review/:documentId", element: <Review /> },
      { path: "/pengadaan/:id", element: <h1>Dokumen pengadaan</h1> },
    ],
    {
      initialEntries: [`/pengadaan/${PROCUREMENT}`, `/pengadaan/${PROCUREMENT}/review/${oe.id}`],
      initialIndex: 1,
    },
  );
  render(
    <ApplicationProviders application={application}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </ApplicationProviders>,
  );
  return { runtime, application, router, oe };
}
const tree = () => screen.getByRole("tree", { name: "Daftar item" });
/** The row of a sheet line in the tree: its uraian, labels, Keterangan and values. */
const row = (sourceRow = 32) =>
  tree().querySelector<HTMLElement>(`[data-source-row="${sourceRow}"]`);
const cell = (field = "material", sourceRow = 32) =>
  row(sourceRow)!.querySelector<HTMLElement>(`[data-field="${field}"]`)!;
const box = (label = "Jumlah Harga Material 2.2.3") => screen.getByLabelText(label);
const change = (value: string, label?: string) =>
  fireEvent.change(box(label), { target: { value } });
const search = (value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: "Cari item" }), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const dialog = () => within(screen.getByRole("dialog", { name: "Perubahan belum disimpan" }));

it("shows the reader's labels and sheet warning on the OE and narrows to Perlu dicek", () => {
  setup(labelled);
  expect(screen.getByText(SHEET_WARNING)).toBeVisible();
  expect(within(row()!).getByText(LABEL.reason)).toBeVisible();

  click("Perlu dicek 1");
  expect(row()).toBeInTheDocument();
  expect(row(31)).toBeNull();
  // One search and one filter on the page: the tree's own.
  expect(screen.getAllByRole("textbox", { name: /Cari/ })).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: /^Perlu dicek/ })).toHaveLength(1);
});

it("shows the OE as the uraian tree, with Jumlah and not Harga Satuan", () => {
  setup();
  expect(screen.queryByRole("treegrid")).toBeNull();
  expect(screen.getByRole("treeitem", { name: /^2\.2\.3 Pengecoran ulang lantai/ })).toBeVisible();
  for (const text of ["Rp86.119.400", "Rp31.179.000"]) expect(within(row()!).getByText(text));
  // The Keterangan Pekerjaan sits under its Item Pekerjaan.
  expect(within(row()!).getByText(/^Termasuk bekisting, perancah/)).toBeVisible();
  // SUBTOTAL BAB I closes Bab I with its Jumlah; TOTAL closes the table.
  expect(within(row(23)!).getByText("SUBTOTAL BAB I")).toBeVisible();
  for (const text of ["Rp31.180.500", "Rp500.849.600"])
    expect(within(row(23)!).getByText(text)).toBeVisible();
  expect(within(row(77)!).getByText("Rp2.640.720.100")).toBeVisible();
});

it("corrects the Uraian and Jumlah of a subtotal in Mode Edit and saves them", async () => {
  const { runtime, oe } = setup();
  click("Edit OE");
  expect(row(23)!.querySelectorAll("input")).toHaveLength(2);
  expect(box("Uraian Pekerjaan baris 23")).toHaveValue("SUBTOTAL BAB I");
  expect(box("Jumlah Harga Material baris 23")).toHaveValue("Rp31.180.500");
  change("SUBTOTAL PERSIAPAN", "Uraian Pekerjaan baris 23");
  change("31.000.000", "Jumlah Harga Material baris 23");
  change("2.640.000.000", "Jumlah Harga Material baris 77");
  expect(cell("material", 23)).toHaveAttribute("data-changed", "true");
  expect(screen.getByText("3 sel diubah")).toBeVisible();
  click("Simpan Perubahan");
  await waitFor(() => expect(screen.getByRole("button", { name: "Edit OE" })).toBeVisible());
  const rows = runtime.documents.queries.getSnapshot().documents.find((d) => d.id === oe.id)!
    .ownerEstimate!.reviewed!.rows;
  const line = (sourceRow: number) => rows.find((r) => r.sourceRow === sourceRow)!;
  expect(line(23).description).toBe("SUBTOTAL PERSIAPAN");
  expect(line(23).material.value).toBe("31000000");
  expect(line(77).material.value).toBe("2640000000");
  expect(within(row(23)!).getByText("Rp31.000.000")).toBeVisible();
});

it("edits Uraian and Jumlah in place, only where a value can be edited", async () => {
  setup();
  expect(tree().querySelector("input,textarea")).toBeNull();
  click("Edit OE");
  // An Item Pekerjaan: Uraian, Jumlah Material and Jumlah Jasa; Satuan and Volume stay as read.
  expect(row()!.querySelectorAll("input")).toHaveLength(2);
  expect(box("Uraian Pekerjaan 2.2.3")).toHaveValue("Pengecoran ulang lantai dermaga beton K-350");
  expect(box()).toHaveValue("Rp86.119.400");
  expect((box("Uraian Pekerjaan baris 33") as HTMLTextAreaElement).value).toMatch(
    /^Termasuk bekisting/,
  );
  // A Kelompok Pekerjaan without a figure of its own gets no empty box.
  expect(row(29)!.querySelectorAll("input")).toHaveLength(0);
  expect(box("Uraian Pekerjaan 2.2")).toBeInTheDocument();

  // The figure as typed while the box has focus, in Rupiah once it leaves.
  fireEvent.focus(box());
  expect(box()).toHaveValue("86119400");
  change("90.000.000");
  fireEvent.blur(box());
  expect(box()).toHaveValue("Rp90.000.000");
  expect(cell()).toHaveAttribute("data-changed", "true");
  expect(screen.getByText("1 sel diubah")).toBeVisible();
  change("Pengecoran ulang lantai dermaga", "Uraian Pekerjaan 2.2.3");
  expect(screen.getByText("2 sel diubah")).toBeVisible();

  // Tab goes to the next box, Enter down the same column.
  const user = userEvent.setup();
  await user.click(box());
  await user.tab();
  expect(box("Jumlah Harga Jasa 2.2.3")).toHaveFocus();
  await user.keyboard("{Enter}");
  expect(box("Jumlah Harga Jasa 2.2.4")).toHaveFocus();
  await user.keyboard("{Shift>}{Enter}{/Shift}");
  expect(box("Jumlah Harga Jasa 2.2.3")).toHaveFocus();
  // Typing in a box just entered replaces its figure.
  await user.keyboard("1");
  expect(box("Jumlah Harga Jasa 2.2.3")).toHaveValue("1");
});

it("cancels a cell with Escape and keeps drafts hidden by a search", () => {
  setup();
  click("Edit OE");
  change("90.000.000");
  fireEvent.blur(box());
  fireEvent.focus(box());
  change("70.000.000");
  fireEvent.keyDown(box(), { key: "Escape" });
  // Back to the draft as it was typed before this visit.
  expect(box()).toHaveValue("90.000.000");
  fireEvent.blur(box());
  fireEvent.focus(box());
  change("86.119.400,00");
  fireEvent.keyDown(box(), { key: "Escape" });
  expect(box()).toHaveValue("90.000.000");
  fireEvent.blur(box());

  // A Keterangan found by search keeps its Item Pekerjaan and the draft on it.
  search("perancah");
  expect(row()).toHaveTextContent("Pengecoran ulang lantai dermaga");
  search("tidak ada");
  expect(screen.getByText("Tidak ada item yang cocok.")).toBeVisible();
  search("");
  expect(box()).toHaveValue("Rp90.000.000");
  change("86.119.400,00");
  expect(screen.queryByRole("button", { name: "Simpan Perubahan" })).toBeNull();
  click("Keluar Mode Edit");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("fills or marks empty a value the reader could not read", async () => {
  const unread: Parameters<typeof createLocalRuntime>[3] = (services, store) => {
    const record = store.state.documents.find(
      (d) => d.procurementId === PROCUREMENT && d.kind === "OE" && !d.supersededBy && !d.removedAt,
    )!;
    const line = record.ownerEstimate!.candidate.rows.find((r) => r.sourceRow === 32)!;
    line.material = { ...line.material, state: "UNAVAILABLE", value: null };
    return services;
  };
  const { runtime, oe } = setup(unread);
  // Saving stops on the unread value: the box takes focus and says why.
  click("Edit OE");
  change("90.000.000", "Jumlah Harga Jasa 2.2.3");
  click("Simpan Perubahan");
  await waitFor(() => expect(box()).toHaveFocus());
  expect(box()).toHaveAccessibleDescription(/Nilai belum tersedia/);
  change("31.179.000", "Jumlah Harga Jasa 2.2.3");
  expect(box()).toHaveValue("");
  expect(box()).toHaveAttribute("placeholder", "Belum tersedia");
  expect(box()).toHaveAttribute("aria-invalid", "true");
  click("Tandai kosong");
  expect(screen.queryByRole("button", { name: "Tandai kosong" })).toBeNull();
  expect(box()).toHaveAttribute("aria-invalid", "false");
  expect(box()).not.toHaveAttribute("placeholder");
  click("Simpan Perubahan");
  await waitFor(() => expect(screen.getByRole("button", { name: "Edit OE" })).toBeVisible());
  const stored = runtime.documents.queries.getSnapshot().documents.find((d) => d.id === oe.id)!;
  expect(stored.ownerEstimate?.reviewed?.rows.find((r) => r.sourceRow === 32)?.material).toEqual(
    expect.objectContaining({ state: "BLANK", value: null }),
  );
});

it("offers all leave options, discards to stored values and saves atomically before leaving", async () => {
  const { runtime, oe } = setup();
  const original = structuredClone(oe);
  click("Edit OE");
  change("90.000.000");
  click("Keluar Mode Edit");
  fireEvent.click(dialog().getByRole("button", { name: "Lanjut Mengedit" }));
  expect(box()).toHaveValue("Rp90.000.000");
  click("Keluar Mode Edit");
  fireEvent.click(dialog().getByRole("button", { name: "Buang Perubahan" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(cell()).toHaveTextContent("Rp86.119.400");
  expect(
    runtime.documents.queries.getSnapshot().documents.find((d) => d.id === original.id),
  ).toEqual(original);
  click("Edit OE");
  change("90.000.000");
  click("Kembali ke pengadaan");
  fireEvent.click(dialog().getByRole("button", { name: "Simpan Perubahan" }));
  await screen.findByRole("heading", { name: "Dokumen pengadaan" });
  const stored = runtime.documents.queries
    .getSnapshot()
    .documents.find((d) => d.id === original.id)!;
  expect(stored.status).toBe("CONFIRMED");
  expect(stored.revision).toBe(original.revision + 1);
  expect(stored.ownerEstimate?.candidate).toEqual(original.ownerEstimate?.candidate);
  expect(
    stored.ownerEstimate?.reviewed?.rows.find((line) => line.sourceRow === 32)?.material.value,
  ).toBe("90000000");
});

it("saves with Ctrl+S in Mode Edit", async () => {
  const { runtime, oe } = setup();
  click("Edit OE");
  change("90.000.000");
  fireEvent.keyDown(box(), { key: "s", ctrlKey: true });
  await waitFor(() => expect(screen.getByRole("button", { name: "Edit OE" })).toBeVisible());
  expect(
    runtime.documents.queries
      .getSnapshot()
      .documents.find((d) => d.id === oe.id)!
      .ownerEstimate?.reviewed?.rows.find((line) => line.sourceRow === 32)?.material.value,
  ).toBe("90000000");
});

it("blocks browser Back, preserves a failed save and proceeds after discard", async () => {
  const { router, application } = setup();
  vi.spyOn(application.documents.commands, "saveAndConfirmOwnerEstimate").mockRejectedValueOnce(
    new Error("Revisi sudah berubah."),
  );
  click("Edit OE");
  change("90.000.000");
  await act(() => router.navigate(-1));
  fireEvent.click(dialog().getByRole("button", { name: "Simpan Perubahan" }));
  await waitFor(() =>
    expect(dialog().getByRole("alert")).toHaveTextContent("Revisi sudah berubah."),
  );
  fireEvent.click(dialog().getByRole("button", { name: "Lanjut Mengedit" }));
  expect(box()).toHaveValue("Rp90.000.000");
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
  await act(() => router.navigate(-1));
  fireEvent.click(dialog().getByRole("button", { name: "Buang Perubahan" }));
  // The OE is still unconfirmed: once its cells are settled, leaving asks to keep or discard it.
  const upload = await screen.findByRole("dialog", { name: "Simpan sebagai draf atau buang?" });
  fireEvent.click(within(upload).getByRole("button", { name: "Simpan sebagai draf" }));
  await screen.findByRole("heading", { name: "Dokumen pengadaan" });
});

it("opens and focuses an invalid price hidden by a fold and a search before saving", async () => {
  setup();
  click("Edit OE");
  change("-1");
  click("Ciutkan semua");
  search("tidak ada");
  expect(screen.queryByLabelText("Jumlah Harga Material 2.2.3")).toBeNull();
  click("Simpan Perubahan");
  const input = await screen.findByLabelText("Jumlah Harga Material 2.2.3");
  await waitFor(() => expect(input).toHaveFocus());
  expect(input).toHaveValue("-1");
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(input).toHaveAccessibleDescription(/angka non-negatif/);
  expect(screen.getByRole("textbox", { name: "Cari item" })).toHaveValue("");
});

it("confirms an unchanged initial extraction in view mode and keeps replaced OE read-only", async () => {
  const { runtime, router, oe } = setup();
  let newId = "";
  await act(async () => {
    const fresh = await runtime.documents.gateway.uploadDocument({
      procurementId: PROCUREMENT,
      kind: "OE",
      sourceId: oe.sourceId,
      name: "OE baru.xlsx",
      replacement: { id: oe.id, revision: oe.revision },
    });
    newId = fresh.id;
    await router.navigate(`/pengadaan/${PROCUREMENT}/review/${newId}`);
  });
  expect(tree().querySelector("input,textarea")).toBeNull();
  expect(screen.queryByRole("button", { name: "Konfirmasi Data" })).toBeNull();
  expect(screen.getByRole("button", { name: "Edit OE" })).toBeEnabled();
  expect(screen.queryByRole("dialog")).toBeNull();
  const fresh = () => runtime.documents.queries.getSnapshot().documents.find((d) => d.id === newId);
  expect(fresh()?.status).toBe("REVIEW_REQUIRED");
  // Leaving no longer confirms it; Konfirmasi does.
  click("Konfirmasi");
  await screen.findByRole("heading", { name: "Dokumen pengadaan" });
  expect(fresh()?.status).toBe("CONFIRMED");
  expect(fresh()?.revision).toBe(2);
  await act(() => router.navigate(`/pengadaan/${PROCUREMENT}/review/${oe.id}`));
  expect(screen.getByRole("button", { name: "Edit OE" })).toBeDisabled();
  expect(screen.getByText(/Data ditampilkan sebagai arsip/)).toBeInTheDocument();
});

it("pins the edit revision and retains the draft when another operation changes the stored OE", async () => {
  const { runtime, oe } = setup();
  click("Edit OE");
  change("90.000.000");
  await act(async () => {
    await runtime.ownerEstimate.saveAndConfirm({
      documentId: oe.id,
      expectedRevision: oe.revision,
      acknowledged: true,
      edits: [{ rowId: `${oe.id}/Rincian OE:r32`, field: "material", value: "95000000" }],
    });
  });
  click("Simpan Perubahan");
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("berubah"));
  expect(box()).toHaveValue("Rp90.000.000");
  click("Keluar Mode Edit");
  fireEvent.click(dialog().getByRole("button", { name: "Buang Perubahan" }));
  await waitFor(() => expect(cell()).toHaveTextContent("Rp95.000.000"));
});
