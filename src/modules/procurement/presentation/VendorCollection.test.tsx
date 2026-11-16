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
  // An available document opens straight from its chip, without the vendor dialog.
  const a5 = state.documents.find(
    (d) => d.vendorId === "vendor-tanjung-arus" && d.kind === "FORM_A5" && !d.supersededBy,
  )!;
  expect(within(priced.closest("tr")!).getByLabelText("Form A5: buka dokumen")).toHaveAttribute(
    "href",
    `/pengadaan/${a5.procurementId}/review/${a5.id}`,
  );
  expect(
    within(priced.closest("tr")!).getByLabelText("Rincian Penawaran: buka dokumen"),
  ).toHaveAttribute("href", expect.stringContaining("/review/"));
  expect(priced.closest("tr")!.querySelector("time")).toHaveAttribute(
    "dateTime",
    "2026-10-12T10:00:00Z",
  );
  const unpriced = screen
    .getByRole("link", { name: "PT Daya Lentera Kencana · Buka dokumen" })
    .closest("tr")!;
  // A missing document opens the vendor dialog, where it is uploaded.
  expect(
    within(unpriced).getByLabelText("Rincian Penawaran: belum tersedia, unggah"),
  ).toHaveAttribute("href", expect.stringContaining("vendor=vendor-daya-lentera"));
  expect(within(unpriced).getByText("Tidak tercatat")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Petak" }));
  expect(screen.getByRole("link", { name: linkName })).toHaveAttribute("href", destination);
});
