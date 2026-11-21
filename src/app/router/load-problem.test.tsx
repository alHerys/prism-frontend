import { act, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { createLoadProblems } from "../bootstrap/load-problems";
import { openPrismTab, stubBrowserForPrism } from "../../testing/prism-tab";

stubBrowserForPrism();

const unreachable = "Server PRISM tidak dapat dihubungi. Periksa koneksi lalu coba lagi.";

it("shows a failed read of the team's data as an error that stays until it is closed", async () => {
  const loadProblems = createLoadProblems();
  // The first read can fail before the page is drawn; the page still shows it.
  loadProblems.report(unreachable);
  const { user } = openPrismTab({ signedInAs: "akun-dewi", loadProblems });
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(unreachable);
  await user.click(within(alert).getByRole("button", { name: "Tutup pemberitahuan" }));
  expect(screen.queryByRole("alert")).toBeNull();

  act(() => loadProblems.report(unreachable));
  expect(await screen.findByRole("alert")).toHaveTextContent(unreachable);
});
