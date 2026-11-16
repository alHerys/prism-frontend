import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it } from "vitest";
import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { createTestApplication as createApplication } from "../../testing/application";
import { ApplicationProviders } from "../../app/providers/ApplicationProviders";
import { Dashboard } from "./Dashboard";

afterEach(cleanup);

function renderDashboard(runtime: ReturnType<typeof createLocalRuntime>) {
  render(
    <ApplicationProviders application={createApplication(runtime)}>
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    </ApplicationProviders>,
  );
}

const hrefOf = (name: string | RegExp, container: HTMLElement = document.body) =>
  within(container).getByRole("link", { name }).getAttribute("href");

it("greets the Evaluator and links every count to the list behind it", () => {
  const runtime = createLocalRuntime(true, true);
  const state = runtime.procurement.queries.getSnapshot();
  renderDashboard(runtime);

  expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(
    /^Selamat (pagi|siang|sore|malam)$/,
  );
  const hero = screen.getByRole("region", { name: /^Selamat/ });
  expect(hrefOf("Pengadaan", hero)).toBe("/pengadaan");
  expect(hrefOf("Draft", hero)).toBe("/pengadaan");
  expect(hrefOf("Hasil Evaluasi", hero)).toBe("/riwayat");
  const counts = within(hero)
    .getAllByRole("definition")
    .map((value) => value.textContent);
  expect(counts[0]).toBe(String(state.procurements.length));
  expect(counts[2]).toBe(String(state.snapshots.length));

  const quick = screen.getByRole("region", { name: "Aksi cepat" });
  expect(
    within(quick)
      .getAllByRole("link")
      .map((link) => link.getAttribute("href")),
  ).toEqual(["/pengadaan?baru=1", "/bank", "/what-if", "/riwayat"]);
  expect(within(quick).getByRole("link", { name: /^What-if \d+ siap$/ })).toBeInTheDocument();
  expect(
    within(quick).getByRole("link", { name: `Riwayat ${state.events.length} aktivitas` }),
  ).toBeInTheDocument();
});

it("shows the three most recently updated Pengadaan as cards with an add card", () => {
  const runtime = createLocalRuntime(true, true);
  const state = runtime.procurement.queries.getSnapshot();
  renderDashboard(runtime);

  const recent = screen.getByRole("region", { name: "Terakhir diperbarui" });
  expect(hrefOf(/Semua pengadaan/, recent)).toBe("/pengadaan");
  const cards = within(recent).getAllByRole("article");
  expect(cards).toHaveLength(Math.min(3, state.procurements.length));
  for (const card of cards) {
    const title = within(card).getByRole("heading", { level: 3 });
    const procurement = state.procurements.find((item) => item.name === title.textContent);
    expect(procurement).toBeDefined();
    expect(within(title).getByRole("link").getAttribute("href")).toBe(
      `/pengadaan/${procurement?.id}`,
    );
    expect(within(card).getByText(procurement!.number)).toBeInTheDocument();
    expect(
      within(card).getByRole("img", { name: /^\d+ dari \d+ dokumen terkonfirmasi$/ }),
    ).toBeInTheDocument();
  }
  expect(hrefOf("Tambah pengadaan", recent)).toBe("/pengadaan?baru=1");
});

it("lists recent activity and the document status", () => {
  const runtime = createLocalRuntime(true, true);
  const state = runtime.procurement.queries.getSnapshot();
  renderDashboard(runtime);

  const activity = screen.getByRole("region", { name: "Aktivitas" });
  expect(hrefOf(/Riwayat/, activity)).toBe("/riwayat");
  const rows = within(activity).getAllByRole("listitem");
  expect(rows).toHaveLength(Math.min(5, state.events.length));
  expect(within(rows[0]).getByText(state.events[0].summary)).toBeInTheDocument();
  expect(rows[0].querySelector("time")?.getAttribute("dateTime")).toBe(state.events[0].createdAt);

  const documents = screen.getByRole("region", { name: "Dokumen" });
  expect(
    within(documents).getByRole("img", {
      name: /^\d+ dokumen: \d+ terkonfirmasi, \d+ Draft$/,
    }),
  ).toBeInTheDocument();
  expect(
    within(documents)
      .getAllByRole("listitem")
      .slice(2)
      .map((row) => row.firstChild?.textContent),
  ).toEqual(["Form A5", "OE", "Penawaran"]);
});

it("offers only the add card and an empty activity list in an empty workspace", () => {
  renderDashboard(createLocalRuntime(false));

  const recent = screen.getByRole("region", { name: "Terakhir diperbarui" });
  expect(within(recent).queryAllByRole("article")).toHaveLength(0);
  expect(hrefOf("Tambah pengadaan", recent)).toBe("/pengadaan?baru=1");
  expect(screen.getByText("Belum ada aktivitas")).toBeInTheDocument();
  expect(
    screen.getByRole("img", { name: "0 dokumen: 0 terkonfirmasi, 0 Draft" }),
  ).toBeInTheDocument();
});
