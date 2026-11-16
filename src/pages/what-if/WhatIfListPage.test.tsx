import { shortFungsi } from "../../shared/kernel/fungsi";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { transferableAbortController } from "node:util";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApplicationProviders } from "../../app/providers/ApplicationProviders";
import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { createTestApplication } from "../../testing/application";
import WhatIfListPage from "./WhatIfListPage";

beforeEach(() => {
  vi.stubGlobal("AbortController", transferableAbortController().constructor);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function setup(url = "/what-if", { seed = true, scenario = false } = {}) {
  const runtime = createLocalRuntime(seed, true);
  const application = createTestApplication(runtime);
  const { whatIf } = application.hea.commands;
  const { procurements } = runtime.procurement.queries.getSnapshot();
  const entries = whatIf.entries(procurements, runtime.hea.queries.getSnapshot().snapshots);
  const ready = entries.filter((entry) => entry.status === "ready").map((e) => e.procurement);
  const blocked = entries.filter((entry) => entry.status !== "ready").map((e) => e.procurement);
  if (scenario) {
    const opened = whatIf.open(runtime.hea.queries.getSnapshot().snapshots, ready[0].id);
    if (opened.status !== "ready") throw new Error("What-if tidak terbuka");
    await application.hea.commands.saveScenario(opened.workspace, {
      name: "Turunkan KNB",
      note: "Untuk rapat negosiasi",
    });
  }
  const router = createMemoryRouter(
    [
      { path: "/what-if", element: <WhatIfListPage /> },
      { path: "/what-if/:id", element: <p>Halaman simulasi</p> },
      { path: "/pengadaan/:id", element: <p>Halaman pengadaan</p> },
    ],
    { initialEntries: [url] },
  );
  render(
    <ApplicationProviders application={application}>
      <RouterProvider router={router} />
    </ApplicationProviders>,
  );
  return { router, ready, blocked };
}

const list = () => within(screen.getByRole("region", { name: "Daftar What-if" }));
const group = (name: RegExp) => within(screen.getByRole("region", { name }));

it("shows every Pengadaan as a card by default, those that can be simulated first", async () => {
  const { ready, blocked } = await setup();
  expect(ready.length).toBeGreaterThan(0);
  expect(blocked.length).toBeGreaterThan(0);
  expect(list().getByRole("button", { name: "Galeri" })).toHaveAttribute("aria-pressed", "true");
  expect(list().queryByRole("table")).not.toBeInTheDocument();
  expect(list().getByText(`${ready.length + blocked.length} pengadaan`)).toBeInTheDocument();

  const readyGroup = group(/^Bisa disimulasikan/);
  expect(readyGroup.getAllByRole("article")).toHaveLength(ready.length);
  const card = within(readyGroup.getByRole("article", { name: ready[0].name }));
  expect(card.getByText(ready[0].number)).toBeInTheDocument();
  expect(card.getByText(shortFungsi(ready[0].functionName))).toBeInTheDocument();
  expect(card.getByText("Titik Awal")).toBeInTheDocument();
  expect(card.getByText("Skenario Tersimpan")).toBeInTheDocument();
  expect(card.getByRole("link", { name: `Buka What-if ${ready[0].name}` })).toHaveAttribute(
    "href",
    `/what-if/${ready[0].id}`,
  );

  const blockedCard = within(
    group(/^Belum bisa disimulasikan/).getByRole("article", { name: blocked[0].name }),
  );
  expect(blockedCard.getByText("Belum ada Hasil Evaluasi HEA")).toBeInTheDocument();
  expect(blockedCard.queryByRole("link", { name: /Buka What-if/ })).not.toBeInTheDocument();
  expect(blockedCard.getByRole("link", { name: "Buka Pengadaan" })).toHaveAttribute(
    "href",
    `/pengadaan/${blocked[0].id}`,
  );
});

it("switches to table rows and keeps the choice in the URL", async () => {
  const { router, ready, blocked } = await setup();
  fireEvent.click(list().getByRole("button", { name: "Tabel" }));
  expect(router.state.location.search).toBe("?tampilan=tabel");
  expect(list().getByRole("button", { name: "Tabel" })).toHaveAttribute("aria-pressed", "true");
  expect(list().queryByRole("article")).not.toBeInTheDocument();

  const readyTable = group(/^Bisa disimulasikan/).getByRole("table");
  expect(
    within(readyTable)
      .getAllByRole("columnheader")
      .map((th) => th.textContent),
  ).toEqual(["Pengadaan", "Titik Awal", "Skenario Tersimpan", "Aksi"]);
  const row = within(
    within(readyTable)
      .getAllByRole("row")
      .find((tr) => tr.textContent?.includes(ready[0].name))!,
  );
  expect(
    row.getByText(`${ready[0].number} · ${shortFungsi(ready[0].functionName)}`),
  ).toBeInTheDocument();
  expect(row.getByRole("link", { name: `Buka What-if ${ready[0].name}` })).toHaveAttribute(
    "href",
    `/what-if/${ready[0].id}`,
  );
  const blockedRow = within(
    group(/^Belum bisa disimulasikan/)
      .getAllByRole("row")
      .find((tr) => tr.textContent?.includes(blocked[0].name))!,
  );
  expect(blockedRow.getByText("Belum ada Hasil Evaluasi HEA")).toBeInTheDocument();
  expect(blockedRow.getByRole("link", { name: "Buka Pengadaan" })).toBeInTheDocument();

  fireEvent.click(list().getByRole("button", { name: "Galeri" }));
  expect(router.state.location.search).toBe("");
  expect(list().queryByRole("table")).not.toBeInTheDocument();
});

it("opens in the table when the URL asks for it", async () => {
  await setup("/what-if?tampilan=tabel");
  expect(list().getByRole("button", { name: "Tabel" })).toHaveAttribute("aria-pressed", "true");
  expect(list().getAllByRole("table")).toHaveLength(2);
});

it("finds a Skenario Tersimpan by name or note under its Pengadaan, in both views", async () => {
  const { ready } = await setup("/what-if", { scenario: true });
  const search = list().getByRole("textbox", { name: "Cari Pengadaan atau Skenario Tersimpan" });
  expect(search).toHaveAttribute("data-workspace-search");
  const card = () => within(list().getByRole("article", { name: ready[0].name }));
  expect(
    within(card().getByText("Skenario Tersimpan").closest("div")!).getByText("1"),
  ).toBeTruthy();

  fireEvent.change(search, { target: { value: "rapat negosiasi" } });
  expect(list().getByText("1 pengadaan · 1 Skenario Tersimpan")).toBeInTheDocument();
  const scenarioLink = card().getByRole("link", { name: "Buka Turunkan KNB" });
  expect(scenarioLink.getAttribute("href")).toMatch(
    new RegExp(`^/what-if/${ready[0].id}\\?skenario=`),
  );
  expect(card().getByText("rapat negosiasi", { selector: "mark" })).toBeInTheDocument();

  fireEvent.click(list().getByRole("button", { name: "Tabel" }));
  const rows = list().getAllByRole("row").slice(1);
  expect(rows).toHaveLength(2);
  expect(rows[1]).toHaveClass("what-if-scenario-row");
  expect(rows[1]).toHaveTextContent("Turunkan KNB");
  expect(rows[1]).toHaveTextContent("Peringkat 1:");
  expect(within(rows[1]).getByRole("link", { name: "Buka Turunkan KNB" })).toBeInTheDocument();
});

it("keeps the controls when nothing matches and clears the search on request", async () => {
  await setup();
  const search = list().getByRole("textbox", { name: "Cari Pengadaan atau Skenario Tersimpan" });
  fireEvent.change(search, { target: { value: "tidak ada yang cocok" } });
  expect(list().getByText("Tidak ditemukan")).toBeInTheDocument();
  expect(list().getByText("0 pengadaan · 0 Skenario Tersimpan")).toBeInTheDocument();
  expect(list().getByRole("button", { name: "Tabel" })).toBeInTheDocument();
  fireEvent.click(list().getByRole("button", { name: "Hapus pencarian" }));
  expect(search).toHaveValue("");
  expect(list().getAllByRole("article").length).toBeGreaterThan(0);
});

it("sorts by name on request", async () => {
  const { ready } = await setup();
  fireEvent.click(list().getByRole("button", { name: "Urutkan: Titik Awal terbaru" }));
  fireEvent.click(screen.getByRole("button", { name: "Nama Pengadaan A–Z" }));
  expect(list().getByRole("button", { name: "Urutkan: Nama Pengadaan A–Z" })).toBeInTheDocument();
  const names = group(/^Bisa disimulasikan/)
    .getAllByRole("heading", { level: 3 })
    .map((heading) => heading.textContent);
  expect(names).toEqual(ready.map((p) => p.name).sort((a, b) => a.localeCompare(b, "id")));
});

it("says there is no Pengadaan yet and keeps the controls", async () => {
  await setup("/what-if", { seed: false });
  expect(list().getByRole("heading", { name: "Belum ada pengadaan" })).toBeInTheDocument();
  expect(
    list().getByRole("textbox", { name: "Cari Pengadaan atau Skenario Tersimpan" }),
  ).toBeInTheDocument();
  expect(list().getByRole("group", { name: "Tampilan" })).toBeInTheDocument();
});
