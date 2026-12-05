import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { createTestApplication as createApplication } from "../../testing/application";
import { ApplicationProviders } from "../../app/providers/ApplicationProviders";
import { SessionProvider } from "../../shared/ui/session";
import type { SessionPort } from "../../shared/kernel/session";
import { Dashboard } from "./Dashboard";

afterEach(cleanup);

/** The Akun is still being checked, so the greeting carries no name here. */
const checking: SessionPort = {
  current: () => new Promise(() => {}),
  signIn: vi.fn(),
  signInAgain: vi.fn(),
  signOut: vi.fn(),
  onSessionEnd: () => () => {},
};

function renderDashboard(runtime: ReturnType<typeof createLocalRuntime>) {
  render(
    <SessionProvider port={checking}>
      <ApplicationProviders application={createApplication(runtime)}>
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      </ApplicationProviders>
    </SessionProvider>,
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
  expect(screen.queryByRole("region", { name: "Aksi cepat" })).toBeNull();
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
    const stages = within(within(card).getByRole("list", { name: "Tahap Kerja" }))
      .getAllByRole("listitem")
      .map((item) => item.querySelector("strong")?.textContent);
    expect(stages).toEqual(["Dokumen", "HEA", "Harga Timpang"]);
  }
  // A Pengadaan whose documents are all Draft: HEA names its condition, as in the list.
  const dermaga = cards.find((card) => card.textContent?.includes("Perbaikan Dermaga"))!;
  expect(within(dermaga).getByRole("list", { name: "Tahap Kerja" })).toHaveTextContent(
    "HEA: Butuh Form A5 terkonfirmasi",
  );
  expect(screen.queryByText(/Pengadaan selesai/i)).toBeNull();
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

it("lists every Pengadaan with unfinished work between the recent cards and the activity", () => {
  const runtime = createLocalRuntime(true, true);
  const state = runtime.procurement.queries.getSnapshot();
  renderDashboard(runtime);

  const pending = screen.getByRole("region", { name: /^Perlu tindakan/ });
  const recent = screen.getByRole("region", { name: "Terakhir diperbarui" });
  const activity = screen.getByRole("region", { name: "Aktivitas" });
  expect(recent.compareDocumentPosition(pending)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(pending.compareDocumentPosition(activity)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

  const drafts = state.documents.filter(
    (item) => item.procurementId === "proc-dermaga" && item.status !== "CONFIRMED",
  );
  const row = within(pending).getByText("Perbaikan Dermaga dan Pengecatan").closest("li")!;
  expect(within(row).getByText(`${drafts.length} dokumen direview`)).toBeInTheDocument();
  expect(hrefOf("Buka Perbaikan Dermaga dan Pengecatan", row)).toBe("/pengadaan/proc-dermaga");
});

it("opens the work of a Pengadaan from anywhere on its row, and closes it again", () => {
  renderDashboard(createLocalRuntime(true, true));

  const pending = screen.getByRole("region", { name: /^Perlu tindakan/ });
  const name = within(pending).getByText("Pemeliharaan Tangki Timbun");
  const row = name.closest("li")!;
  const toggle = within(row).getByRole("button", { name: "Pekerjaan Pemeliharaan Tangki Timbun" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(within(row).queryByRole("link", { name: /Lengkapi/ })).toBeNull();

  fireEvent.click(name);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  const vendor = within(row).getByText("PT Sungai Lebar Rekatama").closest("li")!;
  expect(within(vendor).getByText("Rincian Penawaran")).toBeInTheDocument();
  expect(hrefOf(/Lengkapi/, vendor)).toBe(
    "/pengadaan/proc-tangki-timbun/vendor/vendor-sungai-lebar",
  );
  expect(hrefOf(/Unggah OE/, row)).toBe("/pengadaan/proc-tangki-timbun");

  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(within(row).queryByRole("link", { name: /Lengkapi/ })).toBeNull();
});

it("says nothing is left when no Pengadaan has unfinished work", () => {
  renderDashboard(createLocalRuntime(false));

  const pending = screen.getByRole("region", { name: /^Perlu tindakan/ });
  expect(within(pending).getByRole("heading", { level: 2 }).textContent).toBe("Perlu tindakan0");
  expect(within(pending).getByText("Tidak ada")).toBeInTheDocument();
  expect(within(pending).queryAllByRole("listitem")).toHaveLength(0);
});
