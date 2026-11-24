import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { createTestSession } from "../../../infrastructure/local/testing/test-session";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import { createTestApplication as createApplication } from "../../../testing/application";
import { ApplicationProviders } from "../../../app/providers/ApplicationProviders";
import BankPage from "./BankPage";
afterEach(cleanup);

/** A workbook from public/files; jsdom's File has no arrayBuffer, so the bytes are given here. */
const xlsx = (name: string, as = name) => {
  const bytes = new Uint8Array(readFileSync(`public/files/${name}`));
  const file = new File([bytes], as, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  return Object.assign(file, { arrayBuffer: async () => bytes.slice().buffer });
};

const renderBank = (runtime: ReturnType<typeof createLocalRuntime>) =>
  render(
    <ApplicationProviders application={createApplication(runtime)}>
      <BankPage />
    </ApplicationProviders>,
  );

it("uses every reference in the requested unit without manual selection or comparability edits", async () => {
  const runtime = createLocalRuntime(true, true),
    service = createTestSession(true, false, runtime);
  const before = structuredClone(service.getState().historicalItems);
  const m2 = before.filter((item) => item.unit === "m²");
  renderBank(runtime);
  expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(screen.getByText(`${m2.length} referensi · m²`)).toBeInTheDocument();
  await userEvent.clear(screen.getByLabelText("Uraian pekerjaan"));
  await userEvent.type(screen.getByLabelText("Uraian pekerjaan"), "Pengecatan dinding");
  await userEvent.clear(screen.getByLabelText("Kuantitas"));
  await userEvent.type(screen.getByLabelText("Kuantitas"), "17");
  await userEvent.click(screen.getByRole("button", { name: "Buat estimasi" }));
  await screen.findByRole("heading", { name: "Hasil estimasi · Pengecatan dinding" });
  // Material plus Jasa of each m² reference: 40.000, 42.000, 85.000, 90.000 and 95.000.
  expect(service.getState().estimates[0]).toMatchObject({
    total: "1445000",
    referenceIds: m2.map((item) => item.id),
  });
  expect(service.getState().historicalItems).toEqual(before);
  expect(screen.getByText("Rp 1.445.000")).toBeInTheDocument();
  expect(screen.getByText("Harga satuan").nextElementSibling).toHaveTextContent("Rp 85.000 / m²");
  expect(
    within(screen.getByRole("list", { name: "Referensi yang dipakai" })).getAllByRole("listitem"),
  ).toHaveLength(m2.length);
  expect(screen.getByText("17 m²")).toBeInTheDocument();
  expect(
    screen.getByRole("img", { name: "Rentang referensi Rp 40.000 – Rp 95.000, median Rp 85.000" }),
  ).toBeInTheDocument();
});

it("handles missing units and retains an earlier result after invalid quantity", async () => {
  const runtime = createLocalRuntime(true, true),
    service = createTestSession(true, false, runtime);
  const before = structuredClone(service.getState().estimates);
  renderBank(runtime);
  fireEvent.change(screen.getByLabelText("Satuan"), { target: { value: "unit" } });
  expect(screen.getByText("0 referensi · unit")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Buat estimasi" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Satuan"), { target: { value: "m²" } });
  fireEvent.change(screen.getByLabelText("Kuantitas"), { target: { value: "invalid" } });
  await userEvent.click(screen.getByRole("button", { name: "Buat estimasi" }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Isi dengan angka"));
  expect(screen.getByLabelText("Kuantitas")).toBeInvalid();
  expect(screen.getByLabelText("Kuantitas")).toHaveValue("invalid");
  expect(service.getState().estimates).toEqual(before);
  expect(
    screen.getByRole("heading", { name: `Hasil estimasi · ${before[0].description}` }),
  ).toBeInTheDocument();
});

it("uploads an OE Historis without a Pengadaan and publishes the Items read from it", async () => {
  const runtime = createLocalRuntime(),
    service = createTestSession(true, false, runtime);
  renderBank(runtime);
  expect(screen.getByText("0 Referensi Historis")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Tambah dokumen historis" }));
  expect(screen.queryByLabelText("Pengadaan sumber")).toBeNull();
  await userEvent.upload(screen.getByLabelText("Pilih OE historis"), xlsx("OE-Historis-2024.xlsx"));
  const review = await screen.findByRole("heading", { name: "Review dokumen historis" });
  expect(review).toHaveFocus();
  // The kop names exactly "Asset Operation Kalimantan".
  expect(screen.getByRole("combobox", { name: "Fungsi" })).toHaveTextContent(
    "Asset Operation Kalimantan",
  );
  const table = screen.getByRole("table", { name: "Harga dokumen historis" });
  const galian = within(table).getByText("Galian tanah").closest("tr")!;
  expect(galian).toHaveTextContent("m³");
  expect(galian).toHaveTextContent("–");
  expect(galian).toHaveTextContent("Rp 95.000");
  expect(screen.getByRole("button", { name: "Publikasikan" })).toBeDisabled();
  expect(service.getState().documents.find((d) => d.kind === "HISTORICAL_OE")).toMatchObject({
    procurementId: "",
  });
});

it("counts documents by state and continues an unpublished draft from the list", async () => {
  const runtime = createLocalRuntime(),
    service = createTestSession(true, false, runtime);
  const draft = await service.uploadHistorical(
    xlsx("OE-Historis-2024.xlsx", "OE-baru.xlsx"),
    () => undefined,
  );
  await service.setHistoricalMetadata(
    draft.id,
    { functionName: "Distribution Reliability & Engineering Kalimantan", period: "2024" },
    1,
  );
  renderBank(runtime);
  expect(screen.getByText("1 dokumen")).toBeInTheDocument();
  expect(screen.getByText("0 Referensi Historis")).toBeInTheDocument();
  const library = screen.getByRole("region", { name: "Dokumen historis" });
  const count = (label: string) =>
    within(library).getByText(label, { selector: "dt" }).nextElementSibling;
  expect(count("Dipublikasikan")).toHaveTextContent("0");
  expect(count("Terkonfirmasi")).toHaveTextContent("0");
  expect(count("Draft")).toHaveTextContent("1");
  expect(screen.queryByRole("heading", { name: "Review dokumen historis" })).toBeNull();
  const drafts = within(library).getByRole("list", { name: "Draft" });
  expect(
    within(drafts).getByText("Distribution Reliability & Engineering · 2024"),
  ).toBeInTheDocument();

  await userEvent.click(within(drafts).getByRole("button", { name: "Lanjutkan OE-baru.xlsx" }));
  const review = screen.getByRole("heading", { name: "Review dokumen historis" });
  expect(review).toHaveFocus();
  expect(screen.getByRole("combobox", { name: "Fungsi" })).toHaveTextContent(
    "Distribution Reliability & Engineering Kalimantan",
  );
  expect(screen.getByLabelText("Periode")).toHaveValue("2024");
  await userEvent.click(screen.getByRole("button", { name: "Konfirmasi" }));
  await waitFor(() => expect(count("Terkonfirmasi")).toHaveTextContent("1"));
  await userEvent.click(screen.getByRole("button", { name: "Publikasikan" }));
  await waitFor(() => expect(count("Dipublikasikan")).toHaveTextContent("1"));
  const items = draft.historicalItems!;
  expect(screen.getByText(`${items.length} Referensi Historis`)).toBeInTheDocument();
  expect(within(library).getByText("Tidak ada Draft")).toBeInTheDocument();
  expect(
    screen.getByText(`${items.filter((i) => i.unit === "m²").length} referensi · m²`),
  ).toBeInTheDocument();
});

it("charts references per satuan and per Fungsi, and a satuan bar picks that satuan", async () => {
  const runtime = createLocalRuntime(true, true),
    service = createTestSession(true, false, runtime);
  renderBank(runtime);
  const byUnit = screen.getByRole("heading", { name: "Referensi per satuan" }).closest("section")!;
  const byFunction = screen
    .getByRole("heading", { name: "Referensi per Fungsi" })
    .closest("section")!;
  const references = service.getState().historicalItems;
  const asset = references.filter((r) => r.functionName === "Asset Operation Kalimantan");
  expect(within(byFunction).getByText("Asset Operation").closest("li")).toHaveTextContent(
    `Asset Operation${asset.length}`,
  );
  fireEvent.change(screen.getByLabelText("Satuan"), { target: { value: "unit" } });
  const m2 = references.filter((r) => r.unit === "m²").length;
  const bar = within(byUnit).getByRole("button", { name: `m² ${m2}` });
  expect(bar).toHaveAttribute("aria-pressed", "false");
  await userEvent.click(bar);
  expect(screen.getByLabelText("Satuan")).toHaveValue("m²");
  expect(bar).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Buat estimasi" })).toBeEnabled();
});
