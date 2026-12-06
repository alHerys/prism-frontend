import { act, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { amount } from "../../modules/hea/presentation/what-if-format";
import type { TkdnAdjust } from "../../modules/hea/domain/what-if";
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

/** PRISM with the example data, and the What-if of a Pengadaan with a complete Hasil Evaluasi. */
function whatIfTab() {
  const prism = openPrismTab({
    signedInAs: "akun-dewi",
    runtime: (account) => createLocalRuntime(true, true, undefined, undefined, account),
  });
  const { commands, queries } = prism.application.hea;
  const { snapshots } = queries.getSnapshot();
  const procurementId = snapshots.find(
    (s) => s.module === "HEA" && s.status === "COMPLETE",
  )!.procurementId;
  const opened = commands.whatIf.open(snapshots, procurementId);
  if (opened.status !== "ready") throw new Error("What-if belum bisa dibuka.");
  /** Sub jumlah jasa of the Vendor the page opens on, with TKDN jasa typed as `text`. */
  const services = (text: string, adjust: TkdnAdjust) => {
    const outcome = commands.whatIf.editTkdn(opened.workspace, {
      vendorId: opened.workspace.vendors[0].id,
      section: "services",
      text,
      adjust,
    });
    if ("error" in outcome) throw new Error(outcome.error);
    return outcome.workspace.vendors[0].form.servicesTotal;
  };
  return { prism, procurementId, services };
}

/** Biaya Dalam Negeri and Biaya Luar Negeri of the sub jumlah jasa, without the Titik Awal below. */
const subJumlahJasa = () =>
  within(screen.getByRole("row", { name: /^Sub jumlah jasa/ }))
    .getAllByRole("cell")
    .slice(0, 2)
    .map((cell) => cell.textContent?.replace(/Titik Awal.*$/, ""));

it("offers three options for what adjusts; switching one changes the table at once", async () => {
  const { prism, procurementId, services } = whatIfTab();
  await act(() => prism.router.navigate(`/what-if/${procurementId}`));
  await prism.user.click(await screen.findByRole("button", { name: "Ubah TKDN jasa" }));
  const options = within(screen.getByRole("radiogroup", { name: "Yang menyesuaikan" }));
  expect(options.getAllByRole("radio").map((radio) => radio.textContent)).toEqual([
    "Biaya Total tetap",
    "Biaya Luar Negeri",
    "Biaya Dalam Negeri",
  ]);
  expect(options.getByRole("radio", { name: "Biaya Total tetap" })).toBeChecked();

  const field = screen.getByRole("textbox", { name: "TKDN Jasa baru" });
  await prism.user.clear(field);
  await prism.user.type(field, "95");
  const shown = (text: string, adjust: TkdnAdjust) => {
    const { domestic, foreign } = services(text, adjust);
    return [amount(domestic), amount(foreign)];
  };
  expect(subJumlahJasa()).toEqual(shown("95", "total"));

  await prism.user.click(options.getByRole("radio", { name: "Biaya Luar Negeri" }));
  expect(options.getByRole("radio", { name: "Biaya Luar Negeri" })).toBeChecked();
  expect(subJumlahJasa()).toEqual(shown("95", "foreign"));
  await prism.user.click(options.getByRole("radio", { name: "Biaya Dalam Negeri" }));
  expect(subJumlahJasa()).toEqual(shown("95", "domestic"));

  // The option stays for the next TKDN typed, and for this Vendor and section when it opens again.
  await prism.user.clear(field);
  await prism.user.type(field, "90");
  expect(subJumlahJasa()).toEqual(shown("90", "domestic"));
  await prism.user.click(screen.getByRole("button", { name: "Ubah TKDN barang" }));
  expect(screen.getByRole("radio", { name: "Biaya Total tetap" })).toBeChecked();
  await prism.user.click(screen.getByRole("button", { name: "Ubah TKDN jasa" }));
  expect(screen.getByRole("radio", { name: "Biaya Dalam Negeri" })).toBeChecked();
});

it("disables an option that cannot reach the TKDN, with its reason in a tooltip", async () => {
  const { prism, procurementId, services } = whatIfTab();
  await act(() => prism.router.navigate(`/what-if/${procurementId}`));
  await prism.user.click(await screen.findByRole("button", { name: "Ubah TKDN jasa" }));
  // An option with its reason is wrapped in a tooltip, so look it up each time.
  const domestic = () => screen.getByRole("radio", { name: "Biaya Dalam Negeri" });
  await prism.user.click(domestic());
  const field = screen.getByRole("textbox", { name: "TKDN Jasa baru" });
  await prism.user.clear(field);
  await prism.user.type(field, "100");

  // Biaya Dalam Negeri alone cannot reach 100%: the field says why and the option turns off.
  expect(screen.getByRole("alert")).toHaveTextContent("Harus di bawah 100,00%");
  expect(domestic()).toBeChecked();
  expect(domestic()).toHaveAttribute("aria-disabled", "true");
  const foreign = screen.getByRole("radio", { name: "Biaya Luar Negeri" });
  expect(foreign).toHaveAttribute("aria-disabled", "false");
  await prism.user.hover(domestic());
  expect(await screen.findByRole("tooltip")).toHaveTextContent("Harus di bawah 100,00%");
  await prism.user.unhover(domestic());

  // Another option takes the TKDN in the field.
  await prism.user.click(screen.getByRole("radio", { name: "Biaya Total tetap" }));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  const total = services("100", "total");
  expect(subJumlahJasa()).toEqual([amount(total.domestic), amount(total.foreign)]);
  expect(screen.getByRole("button", { name: "Simpan skenario" })).toBeEnabled();

  // A disabled option changes nothing when clicked.
  await prism.user.click(domestic());
  expect(screen.getByRole("radio", { name: "Biaya Total tetap" })).toBeChecked();
  expect(subJumlahJasa()).toEqual([amount(total.domestic), amount(total.foreign)]);
});
