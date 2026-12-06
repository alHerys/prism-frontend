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

/** PRISM with the example data, on the What-if of a Pengadaan with a complete Hasil Evaluasi. */
async function whatIfPage() {
  const prism = openPrismTab({
    signedInAs: "akun-dewi",
    runtime: (account) => createLocalRuntime(true, true, undefined, undefined, account),
  });
  const { snapshots } = prism.application.hea.queries.getSnapshot();
  const procurementId = snapshots.find(
    (s) => s.module === "HEA" && s.status === "COMPLETE",
  )!.procurementId;
  await act(() => prism.router.navigate(`/what-if/${procurementId}`));
  await screen.findByRole("button", { name: "Ubah TKDN jasa" });
  return prism;
}

const columns = ["domestic", "foreign", "total"] as const;
/** Which of a row's Biaya Dalam Negeri, Biaya Luar Negeri and Biaya Total are highlighted. */
function highlighted(row: RegExp) {
  const cells = within(screen.getByRole("row", { name: row })).getAllByRole("cell");
  return columns.filter((_, index) => cells[index].classList.contains("is-tkdn-moved"));
}
const anyHighlighted = () => document.querySelectorAll(".is-tkdn-moved").length > 0;

it("highlights the figures the open TKDN moved, follows the option, and clears when it closes", async () => {
  const prism = await whatIfPage();
  const card = screen.getByRole("button", { name: "Ubah TKDN jasa" });
  await prism.user.click(card);
  expect(anyHighlighted()).toBe(false);
  const field = screen.getByRole("textbox", { name: "TKDN Jasa baru" });
  await prism.user.clear(field);
  await prism.user.type(field, "95");

  // Biaya Total tetap: Biaya Dalam Negeri and Biaya Luar Negeri move, Biaya Total stays.
  expect(highlighted(/^Sub jumlah jasa/)).toEqual(["domestic", "foreign"]);
  expect(highlighted(/^Jumlah barang dan jasa/)).toEqual(["domestic", "foreign"]);
  expect(highlighted(/^Jumlah Nilai Penawaran/)).toEqual([]);
  expect(highlighted(/^Sub jumlah barang/)).toEqual([]);

  // Biaya Luar Negeri: Biaya Dalam Negeri stays, so the price moves.
  await prism.user.click(screen.getByRole("radio", { name: "Biaya Luar Negeri" }));
  expect(highlighted(/^Sub jumlah jasa/)).toEqual(["foreign", "total"]);
  expect(highlighted(/^Jumlah Nilai Penawaran/)).toEqual(["total"]);

  // TKDN barang was not typed: nothing is highlighted for it.
  await prism.user.click(screen.getByRole("button", { name: "Ubah TKDN barang" }));
  expect(anyHighlighted()).toBe(false);
  await prism.user.click(screen.getByRole("button", { name: "Ubah TKDN jasa" }));
  expect(highlighted(/^Sub jumlah jasa/)).toEqual(["foreign", "total"]);

  // The open card closes its entry; the changed figures stay, without the highlight.
  await prism.user.click(screen.getByRole("button", { name: "Ubah TKDN jasa" }));
  expect(screen.queryByRole("textbox", { name: "TKDN Jasa baru" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ubah TKDN jasa" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(anyHighlighted()).toBe(false);
  expect(
    within(screen.getByRole("row", { name: /^Sub jumlah jasa/ })).getAllByText(/Titik Awal/),
  ).toHaveLength(2);
});

it("closes the TKDN entry with Esc and gives focus back to its card", async () => {
  const prism = await whatIfPage();
  await prism.user.click(screen.getByRole("button", { name: "Ubah TKDN jasa" }));
  const field = screen.getByRole("textbox", { name: "TKDN Jasa baru" });
  await prism.user.clear(field);
  await prism.user.type(field, "95");
  expect(anyHighlighted()).toBe(true);

  await prism.user.keyboard("{Escape}");
  expect(screen.queryByRole("textbox", { name: "TKDN Jasa baru" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ubah TKDN jasa" })).toHaveFocus();
  expect(anyHighlighted()).toBe(false);
});

it("closes the TKDN entry with Esc from an option or Reset TKDN too", async () => {
  const prism = await whatIfPage();
  const card = screen.getByRole("button", { name: "Ubah TKDN jasa" });
  await prism.user.click(card);
  await prism.user.click(screen.getByRole("radio", { name: "Biaya Luar Negeri" }));
  expect(screen.getByRole("radio", { name: "Biaya Luar Negeri" })).toHaveFocus();
  await prism.user.keyboard("{Escape}");
  expect(screen.queryByRole("textbox", { name: "TKDN Jasa baru" })).not.toBeInTheDocument();
  expect(card).toHaveFocus();

  await prism.user.click(card);
  const field = screen.getByRole("textbox", { name: "TKDN Jasa baru" });
  await prism.user.clear(field);
  await prism.user.type(field, "95");
  screen.getByRole("button", { name: "Reset TKDN" }).focus();
  await prism.user.keyboard("{Escape}");
  expect(screen.queryByRole("textbox", { name: "TKDN Jasa baru" })).not.toBeInTheDocument();
  expect(card).toHaveFocus();
});

it("turns off the TKDN card of a section whose Biaya Total is Rp0", async () => {
  const prism = await whatIfPage();
  const jasa = within(screen.getByRole("row", { name: /^Sub jumlah jasa/ }));
  await prism.user.click(jasa.getAllByRole("button")[2]);
  const field = screen.getByRole("textbox", { name: /^Nilai baru Biaya Total sub jumlah jasa/ });
  await prism.user.clear(field);
  await prism.user.type(field, "0");

  expect(screen.getByRole("button", { name: "Ubah TKDN jasa" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Ubah TKDN barang" })).toBeEnabled();
});
