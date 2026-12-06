import { act, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { amount, percent } from "../../modules/hea/presentation/what-if-format";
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
  /** The Vendor the page opens on, with TKDN jasa typed as `text`. */
  const typed = (text: string) => {
    const outcome = commands.whatIf.editTkdn(opened.workspace, {
      vendorId: opened.workspace.vendors[0].id,
      section: "services",
      text,
      adjust: "total",
    });
    if ("error" in outcome) throw new Error(outcome.error);
    return outcome.workspace;
  };
  return { prism, procurementId, titikAwal: opened.workspace, typed };
}

const subJumlahJasa = () => within(screen.getByRole("row", { name: /^Sub jumlah jasa/ }));
const tkdnJasa = () => within(screen.getByRole("region", { name: "TKDN jasa" }));

it("opens the TKDN entry from its card and follows what is typed in the table", async () => {
  const { prism, procurementId, titikAwal, typed } = whatIfTab();
  const was = titikAwal.titikAwal.results[0].tkdn.services;
  const moved = typed("95").vendors[0].form.servicesTotal;
  await act(() => prism.router.navigate(`/what-if/${procurementId}`));

  await prism.user.click(await screen.findByRole("button", { name: "Ubah TKDN jasa" }));
  const field = screen.getByRole("textbox", { name: "TKDN Jasa baru" });
  expect(field).toHaveFocus();
  expect(field).toHaveValue(percent(was).replace("%", ""));

  await prism.user.clear(field);
  await prism.user.type(field, "95");
  expect(subJumlahJasa().getAllByRole("cell")[0]).toHaveTextContent(amount(moved.domestic));
  expect(subJumlahJasa().getAllByRole("cell")[1]).toHaveTextContent(amount(moved.foreign));
  expect(tkdnJasa().getByText("95,00%")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Simpan skenario" })).toBeEnabled();
});

it("refuses a TKDN without changing the table, resets it, and gives way to a cell", async () => {
  const { prism, procurementId, titikAwal } = whatIfTab();
  await act(() => prism.router.navigate(`/what-if/${procurementId}`));
  await prism.user.click(await screen.findByRole("button", { name: "Ubah TKDN jasa" }));
  const field = screen.getByRole("textbox", { name: "TKDN Jasa baru" });
  await prism.user.clear(field);
  await prism.user.type(field, "95");
  expect(tkdnJasa().getByText("95,00%")).toBeInTheDocument();

  // A refused TKDN leaves the table as it was and holds back saving.
  await prism.user.type(field, "x");
  expect(screen.getByRole("alert")).toHaveTextContent("Masukkan persen");
  expect(tkdnJasa().getByText("95,00%")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Simpan skenario" })).toBeDisabled();

  await prism.user.click(screen.getByRole("button", { name: "Reset TKDN" }));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(subJumlahJasa().getAllByRole("cell")[0]).toHaveTextContent(
    amount(titikAwal.vendors[0].form.servicesTotal.domestic),
  );
  expect(screen.getByRole("button", { name: "Reset TKDN" })).toBeDisabled();

  const knb = within(screen.getByRole("row", { name: /^Komponen Bukan Biaya/ }));
  await prism.user.click(knb.getByRole("button"));
  expect(screen.queryByRole("textbox", { name: "TKDN Jasa baru" })).not.toBeInTheDocument();
  expect(
    screen.getByRole("textbox", { name: "Nilai baru Komponen Bukan Biaya (KNB)" }),
  ).toHaveFocus();
});

it("shows the TKDN cards read-only on a Skenario Tersimpan", async () => {
  const { prism, procurementId, typed } = whatIfTab();
  const scenario = await act(() =>
    prism.application.hea.commands.saveScenario(typed("95"), { name: "TKDN jasa", note: "" }),
  );
  await act(() => prism.router.navigate(`/what-if/${procurementId}?skenario=${scenario.id}`));

  expect(await tkdnJasa().findByText("95,00%")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Ubah TKDN jasa" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Ubah TKDN barang" })).not.toBeInTheDocument();
});
