import { transferableAbortController } from "node:util";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { createMockSession } from "../../infrastructure/local/session/mock-session";
import { createTestApplication } from "../../testing/application";
import { trackSignedInAccount } from "../bootstrap/signed-in-account";
import { appRoutes } from "./router";

beforeEach(() => {
  // The Node Request constructor requires a Node AbortSignal rather than jsdom's.
  vi.stubGlobal("AbortController", transferableAbortController().constructor);
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** PRISM wired as the bootstrap wires it: the runtime reads the Akun of the sign in. */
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
  const runtime = createLocalRuntime(false, false, undefined, undefined, session.signedInAccount);
  const router = createMemoryRouter(
    appRoutes(createTestApplication(runtime), { session: session.port }),
    { initialEntries: ["/masuk"] },
  );
  render(<RouterProvider router={router} />);
  return { router, runtime, user: userEvent.setup() };
}

type Prism = ReturnType<typeof openPrism>;

async function signIn({ user }: Prism, identifier: string, password: string) {
  await screen.findByRole("heading", { name: "Masuk ke PRISM", level: 1 });
  await user.type(screen.getByLabelText("Email atau username"), identifier);
  await user.type(screen.getByLabelText("Password", { selector: "input" }), password);
  await user.click(screen.getByRole("button", { name: "Masuk" }));
  await screen.findByRole("navigation", { name: "Navigasi utama" });
}

async function signOut({ user }: Prism) {
  const sidebar = screen.getByRole("navigation", { name: "Navigasi umum" });
  await user.click(within(sidebar).getByRole("button", { name: "Keluar" }));
  const dialog = screen.getByRole("dialog", { name: "Keluar dari PRISM?" });
  await user.click(within(dialog).getByRole("button", { name: "Keluar" }));
}

const createProcurement = (prism: Prism, name: string) =>
  act(() =>
    prism.runtime.procurement.gateway.createProcurement({
      name,
      number: `P-${name}`,
      functionName: "Asset Operation Kalimantan",
      category: "Jasa",
    }),
  );

/** The "Oleh" cell of each Riwayat row, keyed by its Aktivitas. */
async function historyBy(prism: Prism) {
  await act(() => prism.router.navigate("/riwayat"));
  const table = await screen.findByRole("table", { name: "Aktivitas" });
  const headers = within(table)
    .getAllByRole("columnheader")
    .map((cell) => cell.textContent);
  const by = headers.indexOf("Oleh");
  const activity = headers.indexOf("Aktivitas");
  expect(by).toBeGreaterThan(-1);
  return Object.fromEntries(
    within(table)
      .getAllByRole("row")
      .slice(1)
      .map((row) => {
        const cells = within(row).getAllByRole("cell");
        return [cells[activity].textContent, cells[by].textContent];
      }),
  );
}

it("shows who did each Aktivitas in Riwayat, on the Dashboard and in the Pengadaan preview", async () => {
  const prism = openPrism();
  await signIn(prism, "dewi@contoh.test", "Dewi-Prism-26");
  const created = await createProcurement(prism, "Pengecatan Dermaga");

  expect(await historyBy(prism)).toEqual({
    "Pengadaan Pengecatan Dermaga dibuat": "Dewi Anggraini",
  });

  await act(() => prism.router.navigate("/"));
  const dashboard = await screen.findByRole("region", { name: "Aktivitas" });
  expect(within(dashboard).getByRole("listitem")).toHaveTextContent("Dewi Anggraini");

  await act(() => prism.router.navigate(`/pengadaan?pilih=${created.id}`));
  const preview = (await screen.findByRole("heading", { name: "Aktivitas terakhir" })).closest(
    "section",
  )!;
  expect(within(preview).getByRole("listitem")).toHaveTextContent("Dewi Anggraini");
});

it("records another name for another Akun and keeps the earlier one", async () => {
  const prism = openPrism();
  await signIn(prism, "dewi@contoh.test", "Dewi-Prism-26");
  await createProcurement(prism, "Satu");
  await signOut(prism);
  await signIn(prism, "bayu@contoh.test", "Bayu-Prism-26");
  await createProcurement(prism, "Dua");

  expect(await historyBy(prism)).toEqual({
    "Pengadaan Satu dibuat": "Dewi Anggraini",
    "Pengadaan Dua dibuat": "Bayu Pratama",
  });
});
