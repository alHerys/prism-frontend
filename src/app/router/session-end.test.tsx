import { transferableAbortController } from "node:util";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { createMockSession } from "../../infrastructure/local/session/mock-session";
import { createTestApplication } from "../../testing/application";
import type { SessionEndReason, SessionPort } from "../../shared/kernel/session";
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

/**
 * One tab signed in as `accountId` through the mock adapter, opened at `address`. `end` plays the
 * backend refusing a request because the session ended.
 */
function openPrism(
  address: string,
  {
    accountId = "akun-dewi",
    shortSession,
    runtime = createLocalRuntime(false),
    wrap = (port: SessionPort) => port,
  }: {
    accountId?: string | null;
    shortSession?: number;
    runtime?: ReturnType<typeof createLocalRuntime>;
    wrap?: (port: SessionPort) => SessionPort;
  } = {},
) {
  const items = new Map(accountId ? [["prism.session.v1", accountId]] : []);
  const mock = createMockSession({
    delay: 0,
    shortSession,
    storage: () => ({
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => void items.set(key, value),
      removeItem: (key) => void items.delete(key),
    }),
  });
  const listeners = new Set<(reason: SessionEndReason) => void>();
  const port = wrap({
    ...mock,
    onSessionEnd(listener) {
      listeners.add(listener);
      const stop = mock.onSessionEnd(listener);
      return () => {
        listeners.delete(listener);
        stop();
      };
    },
  });
  const router = createMemoryRouter(appRoutes(createTestApplication(runtime), { session: port }), {
    initialEntries: [address],
  });
  render(<RouterProvider router={router} />);
  const path = () => `${router.state.location.pathname}${router.state.location.search}`;
  const end = (reason: SessionEndReason) =>
    act(() => listeners.forEach((listener) => listener(reason)));
  return { path, end, user: userEvent.setup(), port };
}

/** The first load of a lazy page can take a while when the suite runs in parallel. */
const slowLoad = { timeout: 5000 };
const workspace = () => screen.findByRole("navigation", { name: "Navigasi utama" }, slowLoad);
const expiredDialog = () => screen.getByRole("dialog", { name: "Sesi berakhir" });
const dialogPassword = () =>
  within(expiredDialog()).getByLabelText("Password", { selector: "input" });
const dialogButton = (name: string) => within(expiredDialog()).getByRole("button", { name });

async function addProcurementDraft(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Tambah pengadaan" }, slowLoad));
  const draft = screen.getByRole("dialog", { name: "Tambah pengadaan" });
  await user.type(within(draft).getByLabelText("Nama pengadaan"), "Pengadaan belum disimpan");
  return draft;
}

it("asks for the password over the open page and keeps the unsaved form after signing in again", async () => {
  const { end, path, user } = openPrism("/pengadaan");
  const draft = await addProcurementDraft(user);

  await end("SESSION_EXPIRED");
  const dialog = expiredDialog();
  const identity = within(dialog).getByLabelText("Email atau username");
  expect(identity).toHaveValue("dewi@contoh.test");
  expect(identity).toHaveAttribute("readonly");
  expect(dialogPassword()).toHaveFocus();

  await user.type(dialogPassword(), "Dewi-Prism-26");
  await user.click(dialogButton("Masuk"));
  await vi.waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Sesi berakhir" })).toBeNull(),
  );
  const name = within(draft).getByLabelText("Nama pengadaan");
  expect(name).toHaveValue("Pengadaan belum disimpan");
  // The keyboard comes back to where the Evaluator was typing.
  await vi.waitFor(() => expect(name).toHaveFocus());
  expect(path()).toBe("/pengadaan");
});

it("opens when the example short session ends, and signing in again starts a new one", async () => {
  const { path, user } = openPrism("/masuk?ke=%2Fpengadaan", {
    accountId: null,
    shortSession: 1500,
  });
  await user.type(await screen.findByLabelText("Email atau username"), "sesi-singkat@contoh.test");
  await user.type(
    screen.getByLabelText("Password", { selector: "input" }),
    "Contoh-Prism-26{Enter}",
  );
  await addProcurementDraft(user);
  expect(screen.queryByRole("dialog", { name: "Sesi berakhir" })).toBeNull();

  const dialog = await screen.findByRole("dialog", { name: "Sesi berakhir" }, slowLoad);
  expect(within(dialog).getByLabelText("Email atau username")).toHaveValue(
    "sesi-singkat@contoh.test",
  );
  await user.type(dialogPassword(), "Contoh-Prism-26{Enter}");
  await vi.waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Sesi berakhir" })).toBeNull(),
  );
  expect(screen.getByLabelText("Nama pengadaan")).toHaveValue("Pengadaan belum disimpan");
  expect(path()).toBe("/pengadaan");
  expect(
    await screen.findByRole("dialog", { name: "Sesi berakhir" }, slowLoad),
  ).toBeInTheDocument();
});

it("asks for an empty password under the field without signing in", async () => {
  const signInAgain = vi.fn<SessionPort["signInAgain"]>();
  const { end, user } = openPrism("/bantuan", { wrap: (port) => ({ ...port, signInAgain }) });
  await workspace();
  await end("SESSION_EXPIRED");
  await user.click(dialogButton("Masuk"));
  expect(within(expiredDialog()).getByText("Isi password.")).toBeInTheDocument();
  expect(dialogPassword()).toHaveFocus();
  expect(signInAgain).not.toHaveBeenCalled();
  await user.type(dialogPassword(), "x");
  expect(within(expiredDialog()).queryByText("Isi password.")).toBeNull();
});

it("cannot be closed with Esc or a click outside, and keeps focus inside", async () => {
  const { end, user } = openPrism("/pengadaan");
  const draft = await addProcurementDraft(user);
  await end("SESSION_EXPIRED");

  await user.keyboard("{Escape}");
  const overlays = document.querySelectorAll(".modal-overlay");
  await user.click(overlays[overlays.length - 1]);
  expect(expiredDialog()).toBeInTheDocument();
  expect(draft).toBeInTheDocument();

  const inside = [
    dialogPassword(),
    dialogButton("Tampilkan password"),
    dialogButton("Keluar"),
    dialogButton("Masuk"),
  ];
  dialogPassword().focus();
  for (let step = 0; step < 6; step += 1) {
    await user.tab();
    expect(expiredDialog()).toContainElement(document.activeElement as HTMLElement);
  }
  await user.tab({ shift: true });
  expect(expiredDialog()).toContainElement(document.activeElement as HTMLElement);
  expect(inside).toContain(document.activeElement);
});

it("tells why signing in again failed with the Masuk page's message, above the buttons", async () => {
  const { end, user } = openPrism("/bantuan");
  await workspace();
  await end("SESSION_EXPIRED");

  await user.type(dialogPassword(), "salah{Enter}");
  const alert = await within(expiredDialog()).findByRole("alert");
  expect(alert).toHaveTextContent("Email atau password salah.");
  expect(dialogPassword()).toHaveValue("");
  expect(dialogPassword()).toHaveFocus();
  for (const button of [dialogButton("Masuk"), dialogButton("Keluar")])
    expect(alert.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  await user.type(dialogPassword(), "x");
  expect(within(expiredDialog()).queryByRole("alert")).toBeNull();
});

it.each([
  [
    { status: "FAILED", error: "UNREACHABLE" },
    "PRISM tidak bisa dihubungi. Periksa koneksi, lalu coba lagi.",
  ],
  [
    { status: "FAILED", error: "TOO_MANY_ATTEMPTS", retryAfterSeconds: 120 },
    "Terlalu banyak percobaan. Coba lagi dalam 2 menit.",
  ],
] as const)("shows %o as on Masuk", async (answer, message) => {
  const { end, user } = openPrism("/bantuan", {
    wrap: (port) => ({ ...port, signInAgain: async () => answer }),
  });
  await workspace();
  await end("SESSION_EXPIRED");
  await user.type(dialogPassword(), "Dewi-Prism-26");
  await user.click(dialogButton("Masuk"));
  expect(await within(expiredDialog()).findByRole("alert")).toHaveTextContent(message);
});

it("signs out from the dialog to Masuk", async () => {
  const signOut = vi.fn<SessionPort["signOut"]>();
  const { end, path, user } = openPrism("/bantuan", {
    wrap: (port) => ({ ...port, signOut: () => (signOut(), port.signOut()) }),
  });
  await workspace();
  await end("SESSION_EXPIRED");
  await user.click(dialogButton("Keluar"));
  expect(await screen.findByRole("heading", { name: "Masuk ke PRISM" })).toBeInTheDocument();
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(path()).toBe("/masuk");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("asks over a second level page and keeps what was typed there", async () => {
  const runtime = createLocalRuntime(false);
  const procurement = await runtime.procurement.gateway.createProcurement({
    name: "Pengadaan Sesi",
    number: "P-SESI-1",
    functionName: "Asset Operation Kalimantan",
    category: "Jasa",
  });
  const { end, path, user } = openPrism(`/pengadaan/${procurement.id}`, { runtime });
  const link = await screen.findByRole("textbox", { name: "Link Google Drive" }, slowLoad);
  await user.type(link, "https://drive.google.com/drive/folders/belum-disimpan");

  await end("SESSION_EXPIRED");
  await user.type(dialogPassword(), "Dewi-Prism-26{Enter}");
  await vi.waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Sesi berakhir" })).toBeNull(),
  );
  expect(screen.getByRole("textbox", { name: "Link Google Drive" })).toHaveValue(
    "https://drive.google.com/drive/folders/belum-disimpan",
  );
  expect(path()).toBe(`/pengadaan/${procurement.id}`);
});

it("takes an Akun deactivated while working to Masuk with the inactive message", async () => {
  const { end, path, user } = openPrism("/pengadaan");
  await addProcurementDraft(user);

  await end("ACCOUNT_INACTIVE");
  expect(await screen.findByRole("heading", { name: "Masuk ke PRISM" })).toBeInTheDocument();
  expect(path()).toBe("/masuk");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Akun ini sudah nonaktif. Hubungi Admin PRISM.",
  );

  await user.type(screen.getByLabelText("Email atau username"), "bayu@contoh.test");
  expect(screen.queryByRole("alert")).toBeNull();
  await user.type(screen.getByLabelText("Password", { selector: "input" }), "Bayu-Prism-26{Enter}");
  expect(await workspace()).toBeInTheDocument();
  expect(path()).toBe("/");
});

it("cannot leave or send again while the password is checked", async () => {
  let answer!: (result: Awaited<ReturnType<SessionPort["signInAgain"]>>) => void;
  const signInAgain = vi.fn(() => new Promise<never>((resolve) => (answer = resolve as never)));
  const { end, user } = openPrism("/bantuan", { wrap: (port) => ({ ...port, signInAgain }) });
  await workspace();
  await end("SESSION_EXPIRED");
  await user.type(dialogPassword(), "Dewi-Prism-26{Enter}");
  expect(dialogButton("Masuk")).toBeDisabled();
  expect(dialogButton("Keluar")).toBeDisabled();
  await user.keyboard("{Enter}");
  expect(signInAgain).toHaveBeenCalledTimes(1);
  await act(async () => answer({ status: "FAILED", error: "INVALID_CREDENTIALS" }));
  expect(dialogButton("Keluar")).toBeEnabled();
});

it("stays signed out when the Akun is deactivated before the session check answers", async () => {
  let answer!: () => void;
  const { end, path } = openPrism("/bantuan", {
    wrap: (port) => ({
      ...port,
      current: () => new Promise((resolve) => (answer = () => resolve(port.current()))),
    }),
  });
  await screen.findByText("Menyiapkan ruang kerja");
  await end("ACCOUNT_INACTIVE");
  await act(async () => answer());
  expect(await screen.findByRole("heading", { name: "Masuk ke PRISM" })).toBeInTheDocument();
  expect(path()).toBe("/masuk?ke=%2Fbantuan");
});
