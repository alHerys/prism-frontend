import { transferableAbortController } from "node:util";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, vi } from "vitest";
import { trackSignedInAccount } from "../app/bootstrap/signed-in-account";
import type { LoadProblems } from "../app/bootstrap/load-problems";
import { appRoutes } from "../app/router/router";
import { createLocalRuntime } from "../infrastructure/local/runtime";
import { createMockSession } from "../infrastructure/local/session/mock-session";
import type { SignedInAccount } from "../shared/kernel/actor";
import type { SessionPort } from "../shared/kernel/session";
import type { WorkspacePreferencesStorage } from "../shared/kernel/workspace-preferences";
import { createTestApplication } from "./application";

type User = ReturnType<typeof userEvent.setup>;

/** Gives jsdom what the whole PRISM app needs, for every test of the file that calls it. */
export function stubBrowserForPrism() {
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
}

/**
 * One browser tab of PRISM wired as the bootstrap wires it: the mock sign in keeps the Akun in this
 * tab's sessionStorage, and the runtime records that Akun on what it does.
 */
export function openPrismTab({
  entries = ["/"],
  signedInAs = null,
  shortSession,
  session = (mock) => mock,
  runtime = (signedInAccount) =>
    createLocalRuntime(false, false, undefined, undefined, signedInAccount),
  preferencesStorage,
  loadProblems,
}: {
  /** The addresses already in the tab's history; the last one is open. */
  entries?: string[];
  /** The Akun ID a reload of a signed in tab would find. */
  signedInAs?: string | null;
  shortSession?: number;
  /** The port PRISM uses, made from the mock or standing in for it. */
  session?: (mock: SessionPort) => SessionPort;
  runtime?: (signedInAccount: SignedInAccount) => ReturnType<typeof createLocalRuntime>;
  preferencesStorage?: WorkspacePreferencesStorage;
  loadProblems?: LoadProblems;
} = {}) {
  const items = new Map<string, string>(signedInAs ? [["prism.session.v1", signedInAs]] : []);
  const mock = createMockSession({
    delay: 0,
    shortSession,
    storage: () => ({
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => void items.set(key, value),
      removeItem: (key) => void items.delete(key),
    }),
  });
  const tracked = trackSignedInAccount(session(mock));
  const prismRuntime = runtime(tracked.signedInAccount);
  const application = createTestApplication(prismRuntime);
  const router = createMemoryRouter(
    appRoutes(application, { session: tracked.port, preferencesStorage, loadProblems }),
    { initialEntries: entries, initialIndex: entries.length - 1 },
  );
  render(<RouterProvider router={router} />);
  const path = () => {
    const { pathname, search, hash } = router.state.location;
    return `${pathname}${search}${hash}`;
  };
  return { router, path, user: userEvent.setup(), runtime: prismRuntime, application };
}

/** Types into the open Masuk page and presses the Masuk button. */
export async function signInOnMasuk(user: User, identifier: string, password: string) {
  await screen.findByRole("heading", { name: "Masuk ke PRISM", level: 1 });
  await user.type(screen.getByLabelText("Email atau username"), identifier);
  await user.type(screen.getByLabelText("Password", { selector: "input" }), password);
  await user.click(screen.getByRole("button", { name: "Masuk" }));
}

/** Keluar from the sidebar and its confirmation. */
export async function signOutFromSidebar(user: User) {
  const sidebar = screen.getByRole("navigation", { name: "Navigasi umum" });
  await user.click(within(sidebar).getByRole("button", { name: "Keluar" }));
  const dialog = screen.getByRole("dialog", { name: "Keluar dari PRISM?" });
  await user.click(within(dialog).getByRole("button", { name: "Keluar" }));
}
