import { act, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { openPrismTab, stubBrowserForPrism } from "../../testing/prism-tab";

stubBrowserForPrism();
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.assign(URL, { createObjectURL: vi.fn(() => "blob:what-if"), revokeObjectURL: vi.fn() });
});
afterEach(() => {
  Reflect.deleteProperty(URL, "createObjectURL");
  Reflect.deleteProperty(URL, "revokeObjectURL");
});

it("exports the open simulation to a PDF preview once it has a valid change, without saving it", async () => {
  const prism = openPrismTab({
    signedInAs: "akun-dewi",
    runtime: (account) => createLocalRuntime(true, true, undefined, undefined, account),
  });
  const { commands, queries } = prism.application.hea;
  const preview = vi.spyOn(commands, "previewWhatIf");
  const procurementId = "proc-pipa-penyalur";
  await act(() => prism.router.navigate(`/what-if/${procurementId}`));
  const exportPdf = await screen.findByRole("button", { name: "Ekspor PDF" });
  expect(exportPdf).toBeDisabled();

  await prism.user.click(screen.getByRole("button", { name: "Ubah TKDN jasa" }));
  const field = screen.getByRole("textbox", { name: "TKDN Jasa baru" });
  await prism.user.clear(field);
  await prism.user.type(field, "95");
  expect(exportPdf).toBeEnabled();
  // A refused entry holds the export back, as it holds back saving.
  await prism.user.type(field, "x");
  expect(exportPdf).toBeDisabled();
  await prism.user.type(field, "{Backspace}");
  expect(exportPdf).toBeEnabled();

  await prism.user.click(exportPdf);
  const dialog = screen.getByRole("dialog", { name: "Pratinjau PDF What-if" });
  expect(within(dialog).getByRole("status")).toHaveTextContent("Menyiapkan PDF…");
  expect(await within(dialog).findByTitle("PDF Hasil Simulasi What-if")).toHaveAttribute(
    "src",
    "blob:what-if#view=FitH",
  );
  expect(within(dialog).getByRole("link", { name: "Unduh PDF" })).toHaveAttribute(
    "download",
    expect.stringMatching(/^What-if-PRC-2026-009-\d{4}-\d{2}-\d{2}\.pdf$/),
  );
  expect(preview).toHaveBeenCalledTimes(1);
  const [input] = preview.mock.calls[0];
  expect(input.workspace.edits).toHaveLength(1);
  expect(input.printedBy?.name).toBe("Dewi Anggraini");
  expect(input.procurement.number).toBe("PRC-2026-009");
  // Nothing is saved.
  expect(queries.getSnapshot().scenarios).toHaveLength(0);

  await prism.user.click(within(dialog).getByRole("button", { name: "Tutup" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Simpan skenario" })).toBeEnabled();
});

it("exports a Skenario Tersimpan made from an older Hasil Evaluasi, with the Harga Target saved", async () => {
  const prism = openPrismTab({
    signedInAs: "akun-dewi",
    runtime: (account) => createLocalRuntime(true, true, undefined, undefined, account),
  });
  const { commands, queries } = prism.application.hea;
  const preview = vi.spyOn(commands, "previewWhatIf");
  const procurementId = "proc-pipa-penyalur";
  // Saved from a Hasil Evaluasi other than the latest one.
  const scenario = await act(async () => {
    const opened = commands.whatIf.open(queries.getSnapshot().snapshots, procurementId);
    if (opened.status !== "ready") throw new Error("What-if belum bisa dibuka.");
    const { workspace } = opened;
    const changed = commands.whatIf.edit(workspace, {
      vendorId: workspace.vendors[1].id,
      cell: { kind: "knb" },
      text: "1",
    });
    if ("error" in changed) throw new Error(changed.error);
    return commands.saveScenario(
      { ...changed.workspace, titikAwal: { ...changed.workspace.titikAwal, id: "hea-lama" } },
      { name: "KNB Tanjung", note: "Catatan" },
    );
  });
  await act(() => prism.router.navigate(`/what-if/${procurementId}?skenario=${scenario.id}`));
  expect(await screen.findByText("Dibuat dari Hasil Evaluasi lama")).toBeInTheDocument();

  const exportPdf = screen.getByRole("button", { name: "Ekspor PDF" });
  expect(exportPdf).toBeEnabled();
  await prism.user.click(exportPdf);
  const dialog = screen.getByRole("dialog", { name: "Pratinjau PDF What-if" });
  await within(dialog).findByTitle("PDF Hasil Simulasi What-if");
  const [input] = preview.mock.calls[0];
  expect(input.workspace).toBe(scenario.simulation);
  expect(input.scenario).toMatchObject({ old: true, scenario: { id: scenario.id } });
  // The Vendor shown is the one changed, and its Harga Target to peringkat 1 as saved.
  const vendorId = scenario.simulation.vendors[1].id;
  expect(input.target).toEqual({ vendorId, rank: 1, value: scenario.targets[vendorId][0] });
  await prism.user.click(within(dialog).getByRole("button", { name: "Tutup" }));
});
