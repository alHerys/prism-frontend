import { act, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { openPrismTab, stubBrowserForPrism } from "../../testing/prism-tab";

stubBrowserForPrism();
beforeEach(() => {
  // Opening a Pengadaan at its Evaluasi scrolls there; jsdom has no layout.
  Element.prototype.scrollIntoView ??= () => {};
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

type Prism = ReturnType<typeof openPrismTab>;

/** An example Pengadaan whose latest Hasil Evaluasi HEA is complete. */
function evaluatedProcurement({ runtime }: Prism) {
  const { snapshots } = runtime.procurement.queries.getSnapshot();
  return snapshots.find((s) => s.module === "HEA" && s.status === "COMPLETE")!;
}

/** The Leaderboard HEA of one result of the Pengadaan. */
async function leaderboard(prism: Prism, procurementId: string, resultId: string) {
  await act(() => prism.router.navigate(`/pengadaan/${procurementId}?tab=hea&hasil=${resultId}`));
  const heading = await screen.findByRole("heading", { name: "Leaderboard HEA" });
  return within(heading.closest("section")!);
}

it("offers What-if only on the latest complete Hasil Evaluasi HEA", async () => {
  const prism = openPrismTab({
    signedInAs: "akun-dewi",
    runtime: (account) => createLocalRuntime(true, true, undefined, undefined, account),
  });
  const complete = evaluatedProcurement(prism);
  const procurementId = complete.procurementId;

  const latest = await leaderboard(prism, procurementId, complete.id);
  expect(latest.getByRole("link", { name: "What-if" })).toHaveAttribute(
    "href",
    `/what-if/${procurementId}?dari=pengadaan`,
  );

  // The same preferences without one Vendor's Form A5: a newer, partial result.
  const partial = await act(async () => {
    const { procurements, documents } = prism.runtime.procurement.queries.getSnapshot();
    const procurement = procurements.find((p) => p.id === procurementId)!;
    const forms = documents.filter(
      (d) =>
        d.procurementId === procurementId &&
        d.kind === "FORM_A5" &&
        d.status === "CONFIRMED" &&
        !d.removedAt &&
        !d.supersededBy,
    );
    return prism.application.hea.commands.evaluateWithPreferences({
      procurementId,
      preferences: procurement.preferences!,
      expectedRevision: procurement.preferenceRevision,
      documentIds: forms.slice(1).map((d) => d.id),
    });
  });
  expect(partial.status).toBe("PARTIAL");

  const shownPartial = await leaderboard(prism, procurementId, partial.id);
  expect(shownPartial.getByText(/Hasil parsial/)).toBeInTheDocument();
  expect(shownPartial.queryByRole("link", { name: "What-if" })).not.toBeInTheDocument();

  // The older complete result is still shown, but What-if would not start from it.
  const older = await leaderboard(prism, procurementId, complete.id);
  expect(older.queryByRole("link", { name: "What-if" })).not.toBeInTheDocument();
});
