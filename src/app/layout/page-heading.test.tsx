import { screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { openPrismTab, stubBrowserForPrism } from "../../testing/prism-tab";

stubBrowserForPrism();

it.each([
  ["/riwayat", "Riwayat & Statistik"],
  ["/riwayat/", "Riwayat & Statistik"],
  ["/riwayatx", "Halaman tidak ditemukan"],
  ["/pengaturanx", "Halaman tidak ditemukan"],
  ["/pengadaan/a/b/c", "Halaman tidak ditemukan"],
])("titles %s as %s", async (path, title) => {
  openPrismTab({ entries: [path], signedInAs: "akun-dewi" });

  const heading = await screen.findByRole("heading", { level: 1 });
  expect(heading).toHaveTextContent(title);
});
