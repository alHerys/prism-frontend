import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it } from "vitest";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import { VendorCollection } from "./VendorCollection";

afterEach(cleanup);

it("switches layouts without losing vendor destinations and distinguishes availability from confirmation", () => {
  const state = createLocalRuntime(true, true).procurement.queries.getSnapshot();
  const vendors = state.vendors
    .filter((vendor) => ["proc-pipa-penyalur", "proc-genset"].includes(vendor.procurementId))
    .map((vendor) =>
      vendor.id === "vendor-tanjung-arus"
        ? { ...vendor, createdAt: "2026-10-12T10:00:00Z" }
        : vendor,
    );
  render(
    <MemoryRouter>
      <VendorCollection vendors={vendors} documents={state.documents} />
    </MemoryRouter>,
  );
  const linkName = "PT Tanjung Arus Pipindo · Buka dokumen";
  const destination = screen.getByRole("link", { name: linkName }).getAttribute("href");
  expect(screen.getByRole("button", { name: "Petak" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Tabel" }));
  const table = screen.getByRole("table", { name: "vendor" });
  expect(
    within(table)
      .getAllByRole("columnheader")
      .map((header) => header.textContent),
  ).toEqual(["Nama Vendor", "Tanggal Ditambahkan", "DokumenFilter"]);
  const priced = screen.getByRole("link", { name: linkName });
  expect(priced).toHaveAttribute("href", destination);
  expect(within(priced.closest("tr")!).getByLabelText("Form A5: tersedia")).toBeInTheDocument();
  expect(
    within(priced.closest("tr")!).getByLabelText("Penawaran Harga: tersedia"),
  ).toBeInTheDocument();
  expect(priced.closest("tr")!.querySelector("time")).toHaveAttribute(
    "dateTime",
    "2026-10-12T10:00:00Z",
  );
  const unpriced = screen
    .getByRole("link", { name: "PT Daya Lentera Kencana · Buka dokumen" })
    .closest("tr")!;
  expect(within(unpriced).getByLabelText("Penawaran Harga: belum tersedia")).toBeInTheDocument();
  expect(within(unpriced).getByText("Tidak tercatat")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Petak" }));
  expect(screen.getByRole("link", { name: linkName })).toHaveAttribute("href", destination);
});
