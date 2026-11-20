import { transferableAbortController } from "node:util";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SAMPLE_ACCOUNTS } from "../../infrastructure/local/fixtures/synthetic/accounts";
import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { createMockSession } from "../../infrastructure/local/session/mock-session";
import { createTestApplication } from "../../testing/application";
import { trackSignedInAccount } from "../bootstrap/signed-in-account";
import { appRoutes } from "./router";

beforeEach(() => {
  // The Node Request constructor requires a Node AbortSignal rather than jsdom's.
  vi.stubGlobal("AbortController", transferableAbortController().constructor);
  vi.stubGlobal("scrollTo", vi.fn());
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
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** PRISM with the example data, wired as the bootstrap wires it. */
function openPrism() {
  const items = new Map<string, string>();
  const session = trackSignedInAccount(
    createMockSession({
      delay: 0,
      storage: () => ({
        getItem: (key) => items.get(key) ?? null,
        setItem: (key, value) => void items.set(key, value),
        removeItem: (key) => void items.delete(key),
      }),
    }),
  );
  const runtime = createLocalRuntime(true, true, undefined, undefined, session.signedInAccount);
  const application = createTestApplication(runtime);
  const router = createMemoryRouter(appRoutes(application, { session: session.port }), {
    initialEntries: ["/masuk"],
  });
  render(<RouterProvider router={router} />);
  return { router, runtime, application, user: userEvent.setup() };
}

type Prism = ReturnType<typeof openPrism>;

async function signIn({ user }: Prism, email: string) {
  const { password } = SAMPLE_ACCOUNTS.find(({ account }) => account.email === email)!;
  await screen.findByRole("heading", { name: "Masuk ke PRISM", level: 1 });
  await user.type(screen.getByLabelText("Email atau username"), email);
  await user.type(screen.getByLabelText("Password", { selector: "input" }), password);
  await user.click(screen.getByRole("button", { name: "Masuk" }));
  await screen.findByRole("navigation", { name: "Navigasi utama" });
}

async function signOut({ user, router }: Prism) {
  await act(() => router.navigate("/"));
  const sidebar = screen.getByRole("navigation", { name: "Navigasi umum" });
  await user.click(within(sidebar).getByRole("button", { name: "Keluar" }));
  const dialog = screen.getByRole("dialog", { name: "Keluar dari PRISM?" });
  await user.click(within(dialog).getByRole("button", { name: "Keluar" }));
}

/** An example Pengadaan with a complete Hasil Evaluasi HEA, ready for What-if. */
function evaluatedProcurement({ runtime }: Prism) {
  const { snapshots, procurements } = runtime.procurement.queries.getSnapshot();
  const result = snapshots.find(
    (s) =>
      s.module === "HEA" &&
      s.status === "COMPLETE" &&
      snapshots.some((p) => p.module === "PRICE_DEVIATION" && p.procurementId === s.procurementId),
  )!;
  return procurements.find((p) => p.id === result.procurementId)!;
}

/** Calculates HEA again with other Preferensi, as the Evaluator does from the HEA tab. */
const calculateHEA = (prism: Prism, procurementId: string, goods: string) =>
  act(async () => {
    const { preferenceRevision, preferences } = prism.runtime.procurement.queries
      .getSnapshot()
      .procurements.find((p) => p.id === procurementId)!;
    const documentIds = prism.runtime.procurement.queries
      .getSnapshot()
      .documents.filter((d) => d.procurementId === procurementId && d.kind === "FORM_A5")
      .map((d) => d.id);
    await prism.application.hea.commands.evaluateWithPreferences({
      procurementId,
      preferences: { ...preferences!, preferensi_barang: goods },
      expectedRevision: preferenceRevision,
      documentIds,
    });
  });

const saveScenario = (prism: Prism, procurementId: string, name: string) =>
  act(async () => {
    const { commands, queries } = prism.application.hea;
    const opened = commands.whatIf.open(queries.getSnapshot().snapshots, procurementId);
    if (opened.status !== "ready") throw new Error("What-if belum bisa dibuka.");
    await commands.saveScenario(opened.workspace, { name, note: "" });
  });

async function heaByline(prism: Prism, procurementId: string) {
  await act(() => prism.router.navigate(`/pengadaan/${procurementId}?tab=hea`));
  const leaderboard = (await screen.findByRole("heading", { name: "Leaderboard HEA" })).closest(
    "section",
  )!;
  return within(leaderboard).getByText(/Dihitung oleh/).textContent;
}

it("shows who calculated the Hasil Evaluasi HEA and Harga Timpang", async () => {
  const prism = openPrism();
  await signIn(prism, "dewi@contoh.test");
  const procurement = evaluatedProcurement(prism);

  await calculateHEA(prism, procurement.id, "0.07");
  expect(await heaByline(prism, procurement.id)).toMatch(/^Dihitung oleh Dewi Anggraini · /);

  await signOut(prism);
  await signIn(prism, "bayu@contoh.test");
  await calculateHEA(prism, procurement.id, "0.06");
  expect(await heaByline(prism, procurement.id)).toMatch(/^Dihitung oleh Bayu Pratama · /);

  const vendor = prism.runtime.procurement.queries
    .getSnapshot()
    .snapshots.find((s) => s.module === "PRICE_DEVIATION" && s.procurementId === procurement.id)!;
  await act(() =>
    prism.router.navigate(`/pengadaan/${procurement.id}?tab=harga&vendor=${vendor.vendorId}`),
  );
  const overview = await screen.findByRole("region", { name: "Overview Harga Timpang" });
  expect(within(overview).getByText(/Dihitung oleh/)).toHaveTextContent(
    `Dihitung oleh ${vendor.actor!.name} · `,
  );
});

it("shows who saved each Skenario Tersimpan", async () => {
  const prism = openPrism();
  await signIn(prism, "dewi@contoh.test");
  const procurement = evaluatedProcurement(prism);
  await saveScenario(prism, procurement.id, "Skenario Dewi");
  await signOut(prism);
  await signIn(prism, "bayu@contoh.test");
  await saveScenario(prism, procurement.id, "Skenario Bayu");

  await act(() => prism.router.navigate("/what-if"));
  await prism.user.type(
    await screen.findByRole("textbox", { name: "Cari Pengadaan atau Skenario Tersimpan" }),
    "Skenario",
  );
  const found = screen.getByRole("list", { name: "Skenario Tersimpan yang ditemukan" });
  expect(
    within(found).getByRole("link", { name: "Buka Skenario Dewi" }).closest("li"),
  ).toHaveTextContent("Dewi Anggraini · ");
  expect(
    within(found).getByRole("link", { name: "Buka Skenario Bayu" }).closest("li"),
  ).toHaveTextContent("Bayu Pratama · ");

  await prism.user.click(within(found).getByRole("link", { name: "Buka Skenario Dewi" }));
  await screen.findByRole("heading", { name: "What-if", level: 1 });
  expect(await screen.findByText("Disimpan oleh Dewi Anggraini")).toBeInTheDocument();
});
