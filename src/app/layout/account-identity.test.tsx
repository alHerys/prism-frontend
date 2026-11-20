import { screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { defaultWorkspacePreferences } from "../../shared/kernel/workspace-preferences";
import type {
  WorkspacePreferences,
  WorkspacePreferencesStorage,
} from "../../shared/kernel/workspace-preferences";
import { openPrismTab, stubBrowserForPrism } from "../../testing/prism-tab";

stubBrowserForPrism();

/** One tab signed in as `accountId`, with device preferences kept in memory. */
function openPrism(path: string, accountId: string) {
  let stored: WorkspacePreferences | null = null;
  const preferencesStorage: WorkspacePreferencesStorage = {
    load: () => stored,
    save: (preferences) => void (stored = preferences),
  };
  const { router, user } = openPrismTab({
    entries: [path],
    signedInAs: accountId,
    preferencesStorage,
  });
  return { router, user, stored: () => stored };
}

const topbarProfile = () => screen.findByRole("link", { name: "Buka profil ruang kerja" });
const profilePanel = () => screen.findByRole("tabpanel", { name: "Profil" });

it("shows the initials and name of the Akun in the topbar and leads to Pengaturan", async () => {
  const { router, user } = openPrism("/", "akun-dewi");

  const profile = await topbarProfile();
  expect(profile).toHaveTextContent(/^DADewi Anggraini$/);
  // The Dashboard greets the Akun by its first name.
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(
    /^Selamat (pagi|siang|sore|malam), Dewi$/,
  );
  await user.click(profile);

  expect(router.state.location.pathname).toBe("/pengaturan");
  const panel = await profilePanel();
  expect(within(panel).getByText("DA")).toBeInTheDocument();
});

it("shows the name and email of the Akun in Profil as text that cannot be changed", async () => {
  openPrism("/pengaturan", "akun-bayu");

  const panel = await profilePanel();
  expect(within(panel).getByText("Nama lengkap").nextElementSibling).toHaveTextContent(
    "Bayu Pratama",
  );
  expect(within(panel).getByText("Email").nextElementSibling).toHaveTextContent("bayu@contoh.test");
  expect(within(panel).queryByRole("textbox")).not.toBeInTheDocument();
  expect(within(panel).queryByText(/Peran|Bio/)).not.toBeInTheDocument();
  expect(within(panel).getByRole("combobox", { name: "Zona waktu" })).toBeInTheDocument();
});

it("shows the username of the Admin PRISM, whose Akun has no email", async () => {
  openPrism("/pengaturan", "akun-admin");

  const panel = await profilePanel();
  expect(within(panel).getByText("Username").nextElementSibling).toHaveTextContent(
    "Admin PRISM Pertamina",
  );
  expect(within(panel).queryByText("Email")).not.toBeInTheDocument();
  expect(await topbarProfile()).toHaveTextContent(/^APAdmin PRISM Pertamina$/);
});

it("replaces the name in the topbar and Profil when another Akun signs in, without a reload", async () => {
  const { user } = openPrism("/pengaturan", "akun-dewi");
  expect(await topbarProfile()).toHaveTextContent("Dewi Anggraini");

  await user.click(screen.getByRole("button", { name: "Keluar" }));
  const dialog = await screen.findByRole("dialog", { name: "Keluar dari PRISM?" });
  await user.click(within(dialog).getByRole("button", { name: "Keluar" }));
  await screen.findByRole("heading", { name: "Masuk ke PRISM", level: 1 });
  await user.type(screen.getByLabelText("Email atau username"), "sari@contoh.test");
  await user.type(screen.getByLabelText("Password", { selector: "input" }), "Sari-Prism-26");
  await user.click(screen.getByRole("button", { name: "Masuk" }));

  const profile = await topbarProfile();
  expect(profile).toHaveTextContent(/^SKSari Kusuma$/);
  await user.click(profile);
  const panel = await profilePanel();
  expect(within(panel).getByText("Nama lengkap").nextElementSibling).toHaveTextContent(
    "Sari Kusuma",
  );
  expect(within(panel).getByText("Email").nextElementSibling).toHaveTextContent("sari@contoh.test");
});

it("keeps the time zone as a device preference, guarded while it is not saved", async () => {
  const { user, stored } = openPrism("/pengaturan", "akun-dewi");
  const panel = await profilePanel();

  await user.selectOptions(
    within(panel).getByRole("combobox", { name: "Zona waktu" }),
    "Europe/London",
  );
  expect(within(panel).getByText("Perubahan profil belum disimpan.")).toBeInTheDocument();
  await user.click(screen.getByRole("link", { name: "Bantuan" }));
  const guard = await screen.findByRole("dialog", { name: "Perubahan profil belum disimpan" });
  await user.click(within(guard).getByRole("button", { name: "Tetap di pengaturan" }));

  await user.click(within(panel).getByRole("button", { name: "Simpan perubahan" }));
  expect(stored()).toEqual({
    ...defaultWorkspacePreferences(),
    profile: { timeZone: "Europe/London" },
  });
  expect(screen.getByText(/^Profil disimpan\./)).toHaveAttribute("role", "status");
});
