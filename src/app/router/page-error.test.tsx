import { act, cleanup, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { openPrismTab, stubBrowserForPrism } from "../../testing/prism-tab";
import { browserTab } from "./page-reload";

// The page a tab opens can fail to draw: its file is gone after a deploy, or it throws.
const failure = vi.hoisted(() => ({ current: null as Error | null }));
vi.mock("../../modules/procurement/presentation/ProcurementList", async (original) => {
  const real =
    await original<typeof import("../../modules/procurement/presentation/ProcurementList")>();
  return {
    ...real,
    ProcurementList: () => {
      if (failure.current) throw failure.current;
      return <real.ProcurementList />;
    },
  };
});

const detailFailure = vi.hoisted(() => ({ current: null as Error | null }));
vi.mock("../../pages/procurement/ProcurementDetail", async (original) => {
  const real = await original<typeof import("../../pages/procurement/ProcurementDetail")>();
  return {
    ...real,
    ProcurementDetail: () => {
      if (detailFailure.current) throw detailFailure.current;
      return <real.ProcurementDetail />;
    },
  };
});

const shellFailure = vi.hoisted(() => ({ current: null as Error | null }));
vi.mock("../layout/AppShell", async (original) => {
  const real = await original<typeof import("../layout/AppShell")>();
  const { useLocation } = await import("react-router");
  return {
    ...real,
    AppShell: () => {
      // Drawn again on every address, as the real shell is.
      useLocation();
      if (shellFailure.current) throw shellFailure.current;
      return <real.AppShell />;
    },
  };
});

const missingFile = () =>
  new TypeError(
    "Failed to fetch dynamically imported module: https://prism.test/assets/ProcurementList-BtOPtiCL.js",
  );

stubBrowserForPrism();

let reload: ReturnType<typeof vi.spyOn>;
const openTab = (address = "/pengadaan") =>
  openPrismTab({ entries: [address], signedInAs: "akun-dewi" });
beforeEach(() => {
  sessionStorage.clear();
  failure.current = null;
  shellFailure.current = null;
  detailFailure.current = null;
  reload = vi.spyOn(browserTab, "reload").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("reloads a tab whose page file is gone after a deploy, then says PRISM was updated", async () => {
  failure.current = missingFile();
  openTab();
  await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("heading", { name: "Halaman tidak dapat dibuka" })).toBeNull();

  // The reload brings the new version, whose files are there.
  cleanup();
  failure.current = null;
  openTab();
  expect(await screen.findByText("PRISM diperbarui ke versi terbaru.")).toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "Pengadaan", level: 1 })).toBeInTheDocument();
});

it("shows the error page, without reloading again, when the file is still missing after the reload", async () => {
  failure.current = missingFile();
  openTab();
  await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));

  cleanup();
  const { user } = openTab();
  expect(
    await screen.findByRole("heading", { name: "Halaman tidak dapat dibuka" }),
  ).toBeInTheDocument();
  expect(reload).toHaveBeenCalledTimes(1);

  // The update did not bring the page, so no page claims it did, here or on the next one.
  expect(screen.queryByText("PRISM diperbarui ke versi terbaru.")).toBeNull();
  await user.click(screen.getByRole("link", { name: "Dashboard" }));
  expect(
    await screen.findByRole("heading", { name: /^Selamat .*, Dewi$/, level: 1 }),
  ).toBeInTheDocument();
  expect(screen.queryByText("PRISM diperbarui ke versi terbaru.")).toBeNull();
});

it("shows the error page inside the shell when a page throws, and the next address opens", async () => {
  failure.current = new Error("Cannot read properties of undefined (reading 'vendors')");
  const { user } = openTab();
  const error = await screen.findByRole("alert");
  expect(error).toHaveTextContent("Halaman tidak dapat dibuka");
  expect(error).toHaveTextContent("Data yang sudah disimpan tetap aman.");
  expect(error).not.toHaveTextContent("vendors");
  expect(reload).not.toHaveBeenCalled();

  // The sidebar stays, so the Evaluator can leave the page.
  await user.click(screen.getByRole("link", { name: "Dashboard" }));
  expect(
    await screen.findByRole("heading", { name: /^Selamat .*, Dewi$/, level: 1 }),
  ).toBeInTheDocument();
  expect(screen.queryByText("Halaman tidak dapat dibuka")).toBeNull();
});

it("shows the error page on its own, not the router's developer screen, when the shell throws", async () => {
  shellFailure.current = new Error("Cannot read properties of undefined (reading 'name')");
  openTab();
  expect(
    await screen.findByRole("heading", { name: "Halaman tidak dapat dibuka", level: 1 }),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Hey developer/)).toBeNull();
  expect(screen.queryByRole("navigation", { name: "Navigasi umum" })).toBeNull();
});

it("shows the error page on its own on a page drawn without the shell", async () => {
  detailFailure.current = new Error("Cannot read properties of undefined (reading 'stage')");
  openTab("/pengadaan/proc-dermaga");
  expect(
    await screen.findByRole("heading", { name: "Halaman tidak dapat dibuka", level: 1 }),
  ).toBeInTheDocument();
  expect(reload).not.toHaveBeenCalled();
});
