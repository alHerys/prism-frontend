import { act, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { createMockSession } from "../../infrastructure/local/session/mock-session";
import type { SessionPort, SignInResult } from "../../shared/kernel/session";
import { openPrismTab, signInOnMasuk, stubBrowserForPrism } from "../../testing/prism-tab";

stubBrowserForPrism();

/** One browser tab: its sessionStorage, the mock sign in, and PRISM opened at `entries`. */
function openPrism(
  entries: string[],
  {
    signedInAs,
    session,
    runtime,
  }: {
    signedInAs?: string;
    session?: SessionPort;
    runtime?: ReturnType<typeof createLocalRuntime>;
  } = {},
) {
  return openPrismTab({
    entries,
    signedInAs,
    session: session && (() => session),
    runtime: runtime && (() => runtime),
  });
}

async function signInPage() {
  return screen.findByRole("heading", { name: "Masuk ke PRISM", level: 1 });
}
const identity = () => screen.getByLabelText("Email atau username");
const password = () => screen.getByLabelText("Password", { selector: "input" });
const submit = () => screen.getByRole("button", { name: "Masuk" });

const signIn = signInOnMasuk;

it("shows no loading text while the session is checked", async () => {
  let answer!: (value: { status: "SIGNED_OUT" }) => void;
  const session: SessionPort = {
    current: () => new Promise((resolve) => (answer = resolve)),
    signIn: vi.fn(),
    signInAgain: vi.fn(),
    signOut: vi.fn(),
    onSessionEnd: () => () => {},
  };
  openPrism(["/pengadaan"], { session });
  await waitFor(() => expect(answer).toBeDefined());
  expect(screen.queryByText("Menyiapkan ruang kerja")).toBeNull();
  expect(screen.queryByRole("heading", { name: "Masuk ke PRISM" })).toBeNull();
  await act(async () => answer({ status: "SIGNED_OUT" }));
  await signInPage();
});

it.each(["/", "/pengadaan/proc-1/review/doc-1?tab=a5#nilai", "/bantuan", "/tidak-ada"])(
  "sends %s to Masuk without a session and back after signing in",
  async (address) => {
    const { path, user } = openPrism([address]);
    await signInPage();
    expect(screen.queryByRole("navigation", { name: "Navigasi utama" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Keluar" })).toBeNull();
    expect(path()).toBe(address === "/" ? "/masuk" : `/masuk?ke=${encodeURIComponent(address)}`);
    expect(identity()).toHaveFocus();
    await signIn(user, "dewi@contoh.test", "Dewi-Prism-26");
    await vi.waitFor(() => expect(path()).toBe(address));
  },
);

it.each([
  "https://contoh.test/pengadaan",
  "//contoh.test/pengadaan",
  "/\\contoh.test",
  // The browser drops tabs and line breaks from a URL, which would leave `//contoh.test`.
  "/\t/contoh.test",
  "/\n/contoh.test",
  "pengadaan",
  "/masuk",
])("ignores ?ke=%s and opens the Dashboard after signing in", async (target) => {
  const { path, user } = openPrism([`/masuk?ke=${encodeURIComponent(target)}`]);
  await signInPage();
  await signIn(user, "dewi@contoh.test", "Dewi-Prism-26");
  await vi.waitFor(() => expect(path()).toBe("/"));
});

it("takes a signed in Evaluator from Masuk to the Dashboard", async () => {
  const { path } = openPrism(["/masuk"], { signedInAs: "akun-bayu" });
  expect(await screen.findByRole("navigation", { name: "Navigasi utama" })).toBeInTheDocument();
  expect(path()).toBe("/");
});

it("asks for each empty field under it", async () => {
  const { user } = openPrism(["/masuk"]);
  await signInPage();
  await user.click(submit());
  expect(screen.getByText("Isi email.")).toBeInTheDocument();
  expect(screen.getByText("Isi password.")).toBeInTheDocument();
  await user.type(identity(), "dewi@contoh.test");
  await user.keyboard("{Enter}");
  expect(screen.queryByText("Isi email.")).toBeNull();
  expect(screen.getByText("Isi password.")).toBeInTheDocument();
});

it.each([
  ["dewi@contoh.test", "salah", "Email atau password salah."],
  ["orang@contoh.test", "Dewi-Prism-26", "Email atau password salah."],
  ["terkunci@contoh.test", "Contoh-Prism-26", "Terlalu banyak percobaan. Coba lagi dalam 5 menit."],
  ["nonaktif@contoh.test", "Contoh-Prism-26", "Akun ini sudah nonaktif. Hubungi Admin PRISM."],
  [
    "putus@contoh.test",
    "Contoh-Prism-26",
    "PRISM tidak bisa dihubungi. Periksa koneksi, lalu coba lagi.",
  ],
])("tells %s why signing in failed", async (who, secret, message) => {
  const { path, user } = openPrism(["/masuk"]);
  await signInPage();
  await user.type(identity(), who);
  await user.type(password(), secret);
  await user.keyboard("{Enter}");
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(message);
  expect(identity()).toHaveValue(who);
  expect(password()).toHaveValue("");
  expect(path()).toBe("/masuk");
  // The error sits above the Masuk button.
  expect(alert.compareDocumentPosition(submit()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await user.type(password(), "x");
  expect(screen.queryByText(message)).toBeNull();
});

it("rounds the wait up to whole minutes", async () => {
  const session: SessionPort = {
    current: async () => ({ status: "SIGNED_OUT" }),
    signIn: async () => ({ status: "FAILED", error: "TOO_MANY_ATTEMPTS", retryAfterSeconds: 61 }),
    signInAgain: vi.fn(),
    signOut: vi.fn(),
    onSessionEnd: () => () => {},
  };
  const { user } = openPrism(["/masuk"], { session });
  await signInPage();
  await signIn(user, "a@contoh.test", "x");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Terlalu banyak percobaan. Coba lagi dalam 2 menit.",
  );
});

it("cannot send twice while waiting for the answer", async () => {
  let answer!: (result: SignInResult) => void;
  const signInCall = vi.fn(() => new Promise<SignInResult>((resolve) => (answer = resolve)));
  const session: SessionPort = {
    current: async () => ({ status: "SIGNED_OUT" }),
    signIn: signInCall,
    signInAgain: vi.fn(),
    signOut: vi.fn(),
    onSessionEnd: () => () => {},
  };
  const { user } = openPrism(["/masuk"], { session });
  await signInPage();
  await signIn(user, "dewi@contoh.test", "Dewi-Prism-26");
  expect(submit()).toBeDisabled();
  expect(submit()).toHaveAttribute("aria-busy", "true");
  await user.keyboard("{Enter}");
  expect(signInCall).toHaveBeenCalledTimes(1);
  await act(async () => answer({ status: "FAILED", error: "INVALID_CREDENTIALS" }));
  expect(submit()).toBeEnabled();
});

it("shows and hides the password", async () => {
  const { user } = openPrism(["/masuk"]);
  await signInPage();
  await user.type(password(), "rahasia");
  expect(password()).toHaveAttribute("type", "password");
  await user.click(screen.getByRole("button", { name: "Tampilkan password" }));
  expect(password()).toHaveAttribute("type", "text");
  await user.click(screen.getByRole("button", { name: "Sembunyikan password" }));
  expect(password()).toHaveAttribute("type", "password");
});

it("tells a forgetful Evaluator to ask the Admin PRISM", async () => {
  const { user } = openPrism(["/masuk"]);
  await signInPage();
  expect(screen.queryByText("Hubungi Admin PRISM untuk mengatur ulang password.")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Lupa password?" }));
  expect(
    screen.getByText("Hubungi Admin PRISM untuk mengatur ulang password."),
  ).toBeInTheDocument();
});

it("signs out to Masuk, keeps the team's data, and the back button opens no work page", async () => {
  const runtime = createLocalRuntime(false);
  await runtime.procurement.gateway.createProcurement({
    name: "Pengadaan Bersama Tim",
    functionName: "Asset Operation Kalimantan",
    category: "Jasa",
  });
  const { path, router, user } = openPrism(["/pengadaan", "/bantuan"], {
    signedInAs: "akun-dewi",
    runtime,
  });
  const sidebar = await screen.findByRole("navigation", { name: "Navigasi umum" });
  await user.click(within(sidebar).getByRole("button", { name: "Keluar" }));
  const dialog = screen.getByRole("dialog", { name: "Keluar dari PRISM?" });
  expect(dialog).not.toHaveTextContent("Fitur keluar belum tersedia");
  await user.click(within(dialog).getByRole("button", { name: "Keluar" }));
  await signInPage();
  expect(path()).toBe("/masuk");

  await act(() => router.navigate(-1));
  await signInPage();
  expect(screen.queryByRole("navigation", { name: "Navigasi utama" })).toBeNull();
  expect(path()).toBe("/masuk?ke=%2Fpengadaan");

  await signIn(user, "BAYU@contoh.test", "Bayu-Prism-26");
  expect((await screen.findAllByText("Pengadaan Bersama Tim")).length).toBeGreaterThan(0);
});

it("keeps the Keluar dialog over the page until the answer arrives", async () => {
  let answer!: () => void;
  const { path, user } = openPrism(["/bantuan"], {
    signedInAs: "akun-dewi",
    session: {
      ...createMockSession({
        delay: 0,
        storage: () => ({ getItem: () => null, setItem() {}, removeItem() {} }),
      }),
      current: async () => ({
        status: "SIGNED_IN",
        account: {
          id: "akun-dewi",
          name: "Dewi Anggraini",
          email: "dewi@contoh.test",
          username: null,
          role: "MEMBER",
        },
      }),
      signOut: () => new Promise<void>((resolve) => (answer = resolve)),
    },
  });
  const sidebar = await screen.findByRole("navigation", { name: "Navigasi umum" });
  await user.click(within(sidebar).getByRole("button", { name: "Keluar" }));
  const dialog = screen.getByRole("dialog", { name: "Keluar dari PRISM?" });
  await user.click(within(dialog).getByRole("button", { name: "Keluar" }));

  expect(within(dialog).getByRole("button", { name: "Keluar" })).toBeDisabled();
  expect(within(dialog).getByRole("button", { name: "Tetap di PRISM" })).toBeDisabled();
  await user.keyboard("{Escape}");
  expect(screen.getByRole("dialog", { name: "Keluar dari PRISM?" })).toBeInTheDocument();
  expect(path()).toBe("/bantuan");

  await act(async () => answer());
  await signInPage();
  expect(path()).toBe("/masuk");
});

it("stays in PRISM when the Evaluator changes their mind", async () => {
  const { path, user } = openPrism(["/bantuan"], { signedInAs: "akun-dewi" });
  const sidebar = await screen.findByRole("navigation", { name: "Navigasi umum" });
  await user.click(within(sidebar).getByRole("button", { name: "Keluar" }));
  await user.click(screen.getByRole("button", { name: "Tetap di PRISM" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(path()).toBe("/bantuan");
});

it("names the files whose reading Keluar stops, and stops them", async () => {
  const runtime = createLocalRuntime(true, true);
  const procurement = await runtime.procurement.gateway.createProcurement({
    name: "Gudang Uji",
    functionName: "Asset Operation Kalimantan",
    category: "Jasa",
  });
  const { application, router, user } = openPrism(["/bantuan"], {
    signedInAs: "akun-dewi",
    runtime,
  });
  const sidebar = await screen.findByRole("navigation", { name: "Navigasi umum" });
  await user.click(within(sidebar).getByRole("button", { name: "Keluar" }));
  expect(screen.getByRole("dialog", { name: "Keluar dari PRISM?" })).not.toHaveTextContent(
    "dibatalkan",
  );
  await user.click(screen.getByRole("button", { name: "Tetap di PRISM" }));

  const commands = application.documents.commands;
  commands.readsSpreadsheetsWithSteps = true;
  let signal!: AbortSignal;
  vi.spyOn(commands, "prepareOwnerEstimate").mockImplementation((_, progress, watch) => {
    progress("Membaca berkas");
    signal = watch!.signal!;
    return new Promise(() => undefined);
  });
  await act(() => router.navigate(`/pengadaan/${procurement.id}?sumber=manual`));
  // The Pengadaan page is loaded on first use, which takes a while in a cold test run.
  await user.upload(
    await screen.findByLabelText("Pilih berkas dokumen", { selector: "input" }, { timeout: 8000 }),
    new File(["oe"], "OE-Gudang.xlsx"),
  );
  expect(await screen.findByRole("list", { name: "Langkah membaca" })).toBeVisible();
  await act(() => router.navigate("/bantuan"));

  await user.click(
    within(await screen.findByRole("navigation", { name: "Navigasi umum" })).getByRole("button", {
      name: "Keluar",
    }),
  );
  const dialog = screen.getByRole("dialog", { name: "Keluar dari PRISM?" });
  expect(dialog).toHaveAccessibleDescription("Pembacaan OE-Gudang.xlsx akan dibatalkan.");
  await user.click(within(dialog).getByRole("button", { name: "Keluar" }));
  await signInPage();
  expect(signal.aborted).toBe(true);
});

it("shows the steps of an OE being read when the Evaluator comes back to its Pengadaan", async () => {
  const runtime = createLocalRuntime(true, true);
  const procurement = await runtime.procurement.gateway.createProcurement({
    name: "Gudang Kosong",
    functionName: "Asset Operation Kalimantan",
    category: "Jasa",
  });
  const { application, router, user } = openPrism(["/bantuan"], {
    signedInAs: "akun-dewi",
    runtime,
  });
  const commands = application.documents.commands;
  commands.readsSpreadsheetsWithSteps = true;
  vi.spyOn(commands, "prepareOwnerEstimate").mockImplementation((_, progress) => {
    progress("Membaca berkas");
    return new Promise(() => undefined);
  });
  await act(() => router.navigate(`/pengadaan/${procurement.id}?sumber=manual`));
  await user.upload(
    await screen.findByLabelText("Pilih berkas dokumen", { selector: "input" }, { timeout: 8000 }),
    new File(["oe"], "OE-Gudang.xlsx"),
  );
  expect(await screen.findByRole("list", { name: "Langkah membaca" })).toBeVisible();

  await act(() => router.navigate("/bantuan"));
  // An empty Pengadaan opens on its Drive link, but the OE being read keeps its card in view.
  await act(() => router.navigate(`/pengadaan/${procurement.id}`));

  expect(await screen.findByRole("list", { name: "Langkah membaca" })).toBeVisible();
  expect(screen.getByText("OE-Gudang.xlsx")).toBeVisible();
});

it("takes the old address of a reading to its Pengadaan", async () => {
  const { path } = openPrism(["/pengadaan/proc-pipa-penyalur/membaca/reading-1"], {
    signedInAs: "akun-dewi",
  });
  await waitFor(() => expect(path()).toBe("/pengadaan/proc-pipa-penyalur"));
});

it("lets the Evaluator try again when the answer cannot be read", async () => {
  const session: SessionPort = {
    current: async () => ({ status: "SIGNED_OUT" }),
    signIn: async () => {
      throw new Error("Invalid response");
    },
    signInAgain: vi.fn(),
    signOut: vi.fn(),
    onSessionEnd: () => () => {},
  };
  const { user } = openPrism(["/masuk"], { session });
  await signInPage();
  await signIn(user, "dewi@contoh.test", "Dewi-Prism-26");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "PRISM tidak bisa dihubungi. Periksa koneksi, lalu coba lagi.",
  );
  expect(submit()).toBeEnabled();
});

it("answers the session check from the tab without waiting", async () => {
  const session = createMockSession({ storage: () => window.sessionStorage });
  const started = performance.now();
  await session.current();
  expect(performance.now() - started).toBeLessThan(100);
});
