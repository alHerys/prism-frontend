import { act, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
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
});

it("leaves without asking once a continued Skenario Tersimpan is reset to the Titik Awal", async () => {
  const prism = openPrismTab({
    signedInAs: "akun-dewi",
    runtime: (account) => createLocalRuntime(true, true, undefined, undefined, account),
  });
  const { commands, queries } = prism.application.hea;
  const procurementId = queries
    .getSnapshot()
    .snapshots.find((s) => s.module === "HEA" && s.status === "COMPLETE")!.procurementId;
  // A Skenario Tersimpan with one change to the first Vendor's KNB.
  const scenario = await act(async () => {
    const opened = commands.whatIf.open(queries.getSnapshot().snapshots, procurementId);
    if (opened.status !== "ready") throw new Error("What-if belum bisa dibuka.");
    const vendorId = opened.workspace.vendors[0].id;
    const changed = commands.whatIf.edit(opened.workspace, {
      vendorId,
      cell: { kind: "knb" },
      text: "1",
    });
    if ("error" in changed) throw new Error(changed.error);
    return commands.saveScenario(changed.workspace, { name: "Skenario uji", note: "" });
  });
  await act(() => prism.router.navigate(`/what-if/${procurementId}?skenario=${scenario.id}`));

  await prism.user.click(await screen.findByRole("button", { name: "Lanjutkan dari sini" }));
  await prism.user.click(screen.getByRole("button", { name: "Reset Semua" }));
  const confirm = await screen.findByRole("dialog", { name: "Reset semua perubahan?" });
  await prism.user.click(within(confirm).getByRole("button", { name: "Reset Semua" }));
  await prism.user.click(screen.getByRole("button", { name: "Kembali" }));

  expect(screen.queryByRole("dialog", { name: "Tinggalkan simulasi?" })).not.toBeInTheDocument();
  expect(prism.router.state.location.pathname).toBe("/what-if");
});
