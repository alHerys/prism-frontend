import { act, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import {
  openPrismTab,
  signInOnMasuk,
  signOutFromSidebar,
  stubBrowserForPrism,
} from "../../testing/prism-tab";

stubBrowserForPrism();

/** PRISM wired as the bootstrap wires it: the runtime reads the Akun of the sign in. */
const openPrism = () => openPrismTab({ entries: ["/masuk"] });

type Prism = ReturnType<typeof openPrism>;

async function signIn({ user }: Prism, identifier: string, password: string) {
  await signInOnMasuk(user, identifier, password);
  await screen.findByRole("navigation", { name: "Navigasi utama" });
}

const signOut = ({ user }: Prism) => signOutFromSidebar(user);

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
