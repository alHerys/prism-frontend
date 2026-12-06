import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestSession } from "../../../infrastructure/local/testing/test-session";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import { createTestApplication as createApplication } from "../../../testing/application";
import { ApplicationProviders } from "../../../app/providers/ApplicationProviders";
import BankPage from "./BankPage";
import CalculatorPage from "./CalculatorPage";
import { CalculatorView } from "./CalculatorView";
import type { CalculatorModel, CalculatorReference } from "./useCalculator";
import { HistoricalDraft } from "./HistoricalDraft";
import { DomainError } from "../../../shared/kernel/validation";
import { SPREADSHEET_NOT_READ } from "../../documents/application/ports";
import type { DocumentRecord } from "../../documents/domain/models";
import type { HistoricalItem } from "../domain/models";

afterEach(cleanup);
beforeAll(() => {
  // jsdom lacks the scrolling and pointer capture the Radix dropdown calls.
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
});

/** A workbook from public/files; jsdom's File has no arrayBuffer, so the bytes are given here. */
const xlsx = (name: string, as = name) => {
  const bytes = new Uint8Array(readFileSync(`public/files/${name}`));
  const file = new File([bytes], as, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  return Object.assign(file, { arrayBuffer: async () => bytes.slice().buffer });
};

function Location() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}</output>;
}

const renderBank = (runtime: ReturnType<typeof createLocalRuntime>, path = "/bank") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <ApplicationProviders application={createApplication(runtime)}>
        <Routes>
          <Route path="/bank" element={<BankPage />} />
          <Route path="/bank/kalkulator" element={<CalculatorPage />} />
          <Route path="/bank/workspace" element={<h1>OE Workspace</h1>} />
        </Routes>
        <Location />
      </ApplicationProviders>
    </MemoryRouter>,
  );

const location = () => screen.getByTestId("location").textContent;

/** The demo files PRISM would serve, read from public/ since jsdom cannot fetch them. */
function serveDemoFiles() {
  vi.stubGlobal("fetch", async (url: string) => new Response(readFileSync(`public${url}`)));
  // A Draft keeps its source under an object URL, which jsdom lacks.
  vi.stubGlobal(
    "URL",
    Object.assign(class extends URL {}, { createObjectURL: () => "blob:oe-historis" }),
  );
}
afterEach(() => vi.unstubAllGlobals());

const SAMPLE_FOLDER = "https://drive.google.com/drive/folders/contoh-oe-historis";

describe("Bank Data OE", () => {
  it("offers Kalkulator OE and OE Workspace with their counts, above Dokumen historis", async () => {
    const runtime = createLocalRuntime(true, true),
      service = createTestSession(true, false, runtime);
    renderBank(runtime);
    const tools = screen.getByRole("navigation", { name: "Alat Bank Data OE" });
    const calculator = within(tools).getByRole("link", { name: /Kalkulator OE/ });
    const references = service.getState().historicalItems.length;
    expect(calculator).toHaveTextContent(`${references} Referensi Historis`);
    expect(calculator).toHaveAttribute("href", "/bank/kalkulator");
    const workspace = within(tools).getByRole("link", { name: /OE Workspace/ });
    expect(workspace).toHaveTextContent("0 Draft · 0 Selesai");
    expect(workspace).toHaveAttribute("href", "/bank/workspace");
    const library = screen.getByRole("region", { name: "Dokumen historis" });
    expect(within(library).getByText("Dipublikasikan").nextElementSibling).toHaveTextContent("11");
    for (const old of ["Buat estimasi", "Referensi per satuan", "Referensi per Fungsi"])
      expect(screen.queryByText(old)).toBeNull();
    await userEvent.click(workspace);
    expect(location()).toBe("/bank/workspace");
  });

  it("adds an OE Historis from the dialog, without a Pengadaan, as a Draft to review", async () => {
    const runtime = createLocalRuntime(),
      service = createTestSession(true, false, runtime);
    renderBank(runtime);
    await userEvent.click(screen.getByRole("button", { name: "Tambah OE Historis" }));
    const dialog = screen.getByRole("dialog", { name: "Tambah OE Historis" });
    expect(within(dialog).queryByLabelText("Pengadaan sumber")).toBeNull();
    await userEvent.upload(
      within(dialog).getByLabelText("Pilih OE historis"),
      xlsx("OE-Historis-2024.xlsx"),
    );
    const review = await screen.findByRole("heading", { name: "Review dokumen historis" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(review).toHaveFocus();
    // The kop names exactly "Asset Operation Kalimantan".
    expect(screen.getByRole("combobox", { name: "Fungsi" })).toHaveTextContent(
      "Asset Operation Kalimantan",
    );
    const table = screen.getByRole("table", { name: "Harga dokumen historis" });
    const galian = within(table).getByText("Galian tanah").closest("tr")!;
    expect(galian).toHaveTextContent("m³");
    expect(galian).toHaveTextContent("Rp 95.000");
    expect(screen.getByRole("button", { name: "Publikasikan" })).toBeDisabled();
    expect(service.getState().documents.find((d) => d.kind === "HISTORICAL_OE")).toMatchObject({
      procurementId: "",
    });
  });

  it("keeps the dialog open with the reason when a file is already in Bank Data OE", async () => {
    const runtime = createLocalRuntime(true, true);
    renderBank(runtime);
    await userEvent.click(screen.getByRole("button", { name: "Tambah OE Historis" }));
    const dialog = screen.getByRole("dialog", { name: "Tambah OE Historis" });
    await userEvent.upload(
      within(dialog).getByLabelText("Pilih OE historis"),
      xlsx("OE-Historis-2025.xlsx"),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Sudah ada di Bank Data OE.",
    );
  });

  it("takes the OE of a Drive folder as Drafts, leaving out what Bank Data OE already has", async () => {
    serveDemoFiles();
    const runtime = createLocalRuntime(true, true),
      service = createTestSession(true, false, runtime);
    const drafts = () => service.getState().documents.filter((d) => d.status === "REVIEW_REQUIRED");
    renderBank(runtime);
    await userEvent.click(screen.getByRole("button", { name: "Tambah OE Historis" }));
    const dialog = screen.getByRole("dialog", { name: "Tambah OE Historis" });
    const drive = within(dialog).getByRole("group", { name: "Link Google Drive" });
    expect(within(dialog).getByRole("separator")).toHaveTextContent("atau");
    expect(within(dialog).getByLabelText("Pilih OE historis")).toBeInTheDocument();
    await userEvent.type(
      within(drive).getByRole("textbox", { name: "Link Google Drive" }),
      SAMPLE_FOLDER,
    );
    await userEvent.click(within(drive).getByRole("button", { name: "Periksa folder" }));
    expect(within(drive).getByRole("status")).toBeInTheDocument();
    expect(within(drive).getByRole("button", { name: "Batal" })).toBeInTheDocument();
    const preview = await within(drive).findByRole(
      "region",
      { name: "Arsip OE Historis" },
      { timeout: 5000 },
    );
    expect(preview).toHaveTextContent("5 berkas · 4 OE");
    const oes = within(within(preview).getByRole("list", { name: "OE" })).getAllByRole("listitem");
    expect(oes.map((item) => [item.textContent?.includes("Sudah ada"), item.textContent])).toEqual([
      [false, expect.stringContaining("OE Historis 2023")],
      [true, expect.stringContaining("OE-Historis-2024.xlsx")],
      [true, expect.stringContaining("OE-Historis-2025.xlsx")],
      [true, expect.stringContaining("OE-Historis-2026.xlsx")],
    ]);
    await userEvent.click(within(preview).getByRole("button", { name: "Tidak dipakai (1)" }));
    expect(within(preview).getByText("Notulen rapat.docx").closest("li")).toHaveTextContent(
      "Format tidak didukung",
    );
    const before = drafts().length;
    await userEvent.click(within(preview).getByRole("button", { name: "Ambil 1 berkas" }));
    expect(await screen.findByText("1 Draft OE Historis ditambahkan.", {}, { timeout: 5000 }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(drafts().map((d) => [d.name, d.procurementId])).toEqual([
      ["OE Historis 2023.xlsx", ""],
      ...Array.from({ length: before }, () => expect.anything()),
    ]);
    const library = screen.getByRole("region", { name: "Dokumen historis" });
    expect(within(library).getByRole("list", { name: "Draft" })).toHaveTextContent(
      "OE Historis 2023.xlsx",
    );
    // The link is not kept.
    await userEvent.click(screen.getByRole("button", { name: "Tambah OE Historis" }));
    expect(screen.getByRole("textbox", { name: "Link Google Drive" })).toHaveValue("");
    // The demo folder is read with the pauses of the mock adapter.
  }, 20_000);

  it("shows why a link cannot be read, and forgets it when the dialog closes", async () => {
    const runtime = createLocalRuntime(true, true);
    renderBank(runtime);
    await userEvent.click(screen.getByRole("button", { name: "Tambah OE Historis" }));
    const field = screen.getByRole("textbox", { name: "Link Google Drive" });
    await userEvent.type(field, "https://drive.google.com/drive/folders/contoh-sampah");
    await userEvent.click(screen.getByRole("button", { name: "Periksa folder" }));
    expect(await screen.findByRole("alert", {}, { timeout: 5000 })).toHaveTextContent(
      "Folder ada di sampah Google Drive.",
    );
    expect(field).toHaveAttribute("aria-invalid", "true");
    await userEvent.click(screen.getByRole("button", { name: "Tutup" }));
    await userEvent.click(screen.getByRole("button", { name: "Tambah OE Historis" }));
    expect(screen.getByRole("textbox", { name: "Link Google Drive" })).toHaveValue("");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says when a folder holds no OE, with each file left out and why", async () => {
    const runtime = createLocalRuntime(true, true);
    renderBank(runtime);
    await userEvent.click(screen.getByRole("button", { name: "Tambah OE Historis" }));
    await userEvent.type(
      screen.getByRole("textbox", { name: "Link Google Drive" }),
      "https://drive.google.com/drive/folders/contoh-oe-tanpa-oe",
    );
    await userEvent.click(screen.getByRole("button", { name: "Periksa folder" }));
    const preview = await screen.findByRole(
      "region",
      { name: "Arsip Pengadaan" },
      { timeout: 5000 },
    );
    expect(within(preview).getByText("Tidak ada OE.")).toBeInTheDocument();
    // Nothing can be used, so the files left out are open.
    expect(within(preview).getByText("Perhitungan HEA.xlsx").closest("li")).toHaveTextContent(
      "Bukan OE",
    );
    expect(within(preview).getByRole("button", { name: "Ambil 0 berkas" })).toBeDisabled();
  });

  it("offers only the upload where Drive is not read for OE Historis", async () => {
    const runtime = createLocalRuntime(true, true);
    renderBank({ ...runtime, historicalPrices: { ...runtime.historicalPrices, drive: undefined } });
    await userEvent.click(screen.getByRole("button", { name: "Tambah OE Historis" }));
    const dialog = screen.getByRole("dialog", { name: "Tambah OE Historis" });
    expect(within(dialog).queryByRole("textbox", { name: "Link Google Drive" })).toBeNull();
    expect(within(dialog).queryByRole("separator")).toBeNull();
    expect(within(dialog).getByLabelText("Pilih OE historis")).toBeInTheDocument();
  });

  it("counts documents by state and continues an unpublished Draft from the list", async () => {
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
    expect(screen.getByRole("link", { name: /Kalkulator OE/ })).toHaveTextContent(
      "0 Referensi Historis",
    );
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
    expect(screen.getByRole("heading", { name: "Review dokumen historis" })).toHaveFocus();
    expect(screen.getByLabelText("Periode")).toHaveValue("2024");
    await userEvent.click(screen.getByRole("button", { name: "Konfirmasi" }));
    await waitFor(() => expect(count("Terkonfirmasi")).toHaveTextContent("1"));
    await userEvent.click(screen.getByRole("button", { name: "Publikasikan" }));
    await waitFor(() => expect(count("Dipublikasikan")).toHaveTextContent("1"));
    expect(screen.getByRole("link", { name: /Kalkulator OE/ })).toHaveTextContent(
      `${draft.historicalItems!.length} Referensi Historis`,
    );
    expect(within(library).getByText("Tidak ada Draft")).toBeInTheDocument();
  });
});

describe("Kalkulator OE", () => {
  const references = () => screen.getByRole("table", { name: "Acuan harga" });
  const result = () => screen.getByRole("region", { name: "Hasil estimasi" });
  const line = (label: string) => within(result()).getByText(label).nextElementSibling;

  it("shows the Acuan harga and the Hasil estimasi of the latest estimate, with the formula", () => {
    const runtime = createLocalRuntime(true, true);
    renderBank(runtime, "/bank/kalkulator");
    expect(screen.getByLabelText("Uraian pekerjaan")).toHaveValue("Pengecatan tangki");
    expect(screen.getByRole("combobox", { name: "Satuan" })).toHaveTextContent("m²");
    expect(screen.getByLabelText("Kuantitas")).toHaveValue("10");
    const rows = within(references()).getAllByRole("row").slice(1);
    const cells = (row: HTMLElement) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(rows.map(cells)).toEqual([
      [
        "OE-Historis-2024.xlsxPengecatan TangkiPengecatan tangki timbunLihat sumber OE-Historis-2024.xlsx",
        "2024",
        "850 m²",
        "Rp55.000",
        "Rp30.000",
        "Rp85.000",
      ],
      [
        "OE-Historis-2025.xlsxPengecatanPengecatan tangkiLihat sumber OE-Historis-2025.xlsx",
        "2025",
        "640 m²",
        "Rp60.000",
        "Rp30.000",
        "Rp90.000",
      ],
      [
        "OE-Historis-2026.xlsxPengecatan TangkiPengecatan ulang tangki timbunLihat sumber OE-Historis-2026.xlsx",
        "2026",
        "900 m²",
        "Rp65.000",
        "Rp30.000",
        "Rp95.000",
      ],
      [
        "OE-Historis-2023-Fasilitas-Avtur.xlsxPengecatanPengecatan tangki timbun avturLihat sumber OE-Historis-2023-Fasilitas-Avtur.xlsx",
        "2023",
        "860 m²",
        "Rp61.200",
        "Rp32.800",
        "Rp94.000",
      ],
      [
        "OE-Historis-2025-Revitalisasi-Tangki.xlsxPelapisan dan PengecatanPengecatan tangki sistem epoksi tiga lapisLihat sumber OE-Historis-2025-Revitalisasi-Tangki.xlsx",
        "2025",
        "1.150 m²",
        "Rp64.800",
        "Rp32.900",
        "Rp97.700",
      ],
      [
        "OE-Historis-2025-Bangunan-DPPU.xlsxPengecatan dan PerlengkapanPengecatan tangki avtur bagian luarLihat sumber OE-Historis-2025-Bangunan-DPPU.xlsx",
        "2025",
        // 280 m² in the fixture, every volume of that OE times 0,8.
        "224 m²",
        "Rp66.100",
        "Rp37.900",
        "Rp104.000",
      ],
    ]);
    for (const header of ["Sumber", "Tahun", "Volume", "Material / m²", "Jasa / m²", "Total / m²"])
      expect(within(references()).getByRole("columnheader", { name: header })).toBeVisible();
    const source = within(rows[0]).getByRole("link", {
      name: "Lihat sumber OE-Historis-2024.xlsx",
    });
    expect(source.getAttribute("href")).toMatch(/OE-Historis-2024\.xlsx$/);
    expect(line("Harga satuan acuan")).toHaveTextContent("Rp94.400 / m²");
    // Six references, their Total per satuan from Rp85.000 to Rp104.000.
    expect(within(result()).getByText("6 acuan · Rp85.000 – Rp104.000 / m²")).toBeInTheDocument();
    expect(line("Material / m²")).toHaveTextContent("Rp63.000");
    expect(line("Jasa / m²")).toHaveTextContent("Rp31.400");
    expect(within(result()).getByText("10 m² × Rp94.400 / m²")).toBeInTheDocument();
    expect(within(result()).getByText("Rp944.000", { selector: "strong" })).toBeInTheDocument();
    expect(line("Total material")).toHaveTextContent("Rp630.000");
    expect(line("Total jasa")).toHaveTextContent("Rp314.000");
    expect(screen.queryByText(/median/i)).toBeNull();
    expect(screen.queryByRole("combobox", { name: /Metode/ })).toBeNull();
  });

  it("estimates a new uraian from the units in Bank Data OE, and says when nothing matches", async () => {
    const runtime = createLocalRuntime(true, true),
      service = createTestSession(true, false, runtime);
    renderBank(runtime, "/bank/kalkulator");
    const unit = screen.getByRole("combobox", { name: "Satuan" });
    unit.focus();
    await userEvent.keyboard("{Enter}");
    // One choice per Satuan Standar: the references write both Ls and ls, and ltr.
    const units = screen.getAllByRole("option").map((o) => o.textContent);
    expect(units).toEqual([...new Set(units)].sort((a, b) => a!.localeCompare(b!, "id-ID")));
    expect(units).toEqual(expect.arrayContaining(["ls", "l", "m²", "m³"]));
    expect(units).not.toContain("Ls");
    expect(units).not.toContain("ltr");
    await userEvent.click(screen.getByRole("option", { name: "m³" }));
    await userEvent.clear(screen.getByLabelText("Uraian pekerjaan"));
    await userEvent.type(screen.getByLabelText("Uraian pekerjaan"), "GALIAN tanah");
    await userEvent.clear(screen.getByLabelText("Kuantitas"));
    await userEvent.type(screen.getByLabelText("Kuantitas"), "2.5");
    await userEvent.click(screen.getByRole("button", { name: "Hitung estimasi" }));
    // Jasa only: Galian tanah 95.000 and 98.000, Galian tanah untuk pondasi 102.000, Pembuangan
    // tanah galian 45.000, Galian tanah jalur pipa 84.900, and from the confirmed OE of
    // Penggantian Pipa Penyalur 92.800, 65.300 and 49.000; the middle is (84.900 + 92.800) / 2.
    await waitFor(() => expect(line("Harga satuan acuan")).toHaveTextContent("Rp88.850 / m³"));
    expect(within(references()).getAllByRole("row")).toHaveLength(9);
    // No Material counts as 0: the Total per satuan is the Jasa alone.
    expect(within(result()).getByText("8 acuan · Rp45.000 – Rp102.000 / m³")).toBeInTheDocument();
    expect(line("Material / m³")).toHaveTextContent("Rp0");
    expect(within(result()).getByText("2,5 m³ × Rp88.850 / m³")).toBeInTheDocument();
    expect(within(result()).getByText("Rp222.125", { selector: "strong" })).toBeInTheDocument();
    expect(service.getState().estimates[0]).toMatchObject({ unit: "m³", total: "222125" });

    await userEvent.type(screen.getByLabelText("Uraian pekerjaan"), " batu");
    await userEvent.click(screen.getByRole("button", { name: "Hitung estimasi" }));
    expect(await screen.findByText("Tidak ada acuan harga yang cocok.")).toHaveAttribute(
      "role",
      "status",
    );
    expect(screen.queryByRole("table", { name: "Acuan harga" })).toBeNull();
  });

  it("finds the references of every spelling of the chosen Satuan Standar", async () => {
    renderBank(createLocalRuntime(true, true), "/bank/kalkulator");
    screen.getByRole("combobox", { name: "Satuan" }).focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(screen.getByRole("option", { name: "ls" }));
    await userEvent.clear(screen.getByLabelText("Uraian pekerjaan"));
    await userEvent.type(screen.getByLabelText("Uraian pekerjaan"), "kalibrasi");
    await userEvent.clear(screen.getByLabelText("Kuantitas"));
    await userEvent.type(screen.getByLabelText("Kuantitas"), "1");
    await userEvent.click(screen.getByRole("button", { name: "Hitung estimasi" }));
    // Kalibrasi instrumen level is written Ls; the other two ls. Jasa 3.450.600, 7.014.100 and
    // 9.781.100; the middle is 7.014.100.
    await waitFor(() => expect(line("Harga satuan acuan")).toHaveTextContent("Rp7.014.100 / ls"));
    expect(
      within(result()).getByText("3 acuan · Rp3.450.600 – Rp9.781.100 / ls"),
    ).toBeInTheDocument();
    expect(
      within(references())
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[0].textContent),
    ).toEqual([
      "OE-Historis-2025-Revitalisasi-Tangki.xlsxInstrumentasi TangkiKalibrasi instrumen levelLihat sumber OE-Historis-2025-Revitalisasi-Tangki.xlsx",
      "OE-Penggantian-Pipa-Penyalur.xlsxPerlengkapan dan InstrumenKalibrasi instrumen tekanan dan suhuLihat sumber OE-Penggantian-Pipa-Penyalur.xlsx",
      "OE-Penggantian-Pipa-Penyalur.xlsxPengujianKalibrasi alat pencatat tekananLihat sumber OE-Penggantian-Pipa-Penyalur.xlsx",
    ]);
    // The Volume keeps each reference's own spelling of the satuan.
    expect(
      within(references())
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[2].textContent),
    ).toEqual(["1 Ls", "1 ls", "1 ls"]);
  });

  it("marks a harga that rests on one reference as 1 acuan, without a range", async () => {
    renderBank(createLocalRuntime(true, true), "/bank/kalkulator");
    screen.getByRole("combobox", { name: "Satuan" }).focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(screen.getByRole("option", { name: "ls" }));
    await userEvent.clear(screen.getByLabelText("Uraian pekerjaan"));
    await userEvent.type(screen.getByLabelText("Uraian pekerjaan"), "kalibrasi instrumen level");
    await userEvent.clear(screen.getByLabelText("Kuantitas"));
    await userEvent.type(screen.getByLabelText("Kuantitas"), "1");
    await userEvent.click(screen.getByRole("button", { name: "Hitung estimasi" }));
    await waitFor(() => expect(line("Harga satuan acuan")).toHaveTextContent("Rp7.014.100 / ls"));
    expect(within(result()).getByText("1 acuan")).toBeInTheDocument();
    expect(within(result()).queryByText(/acuan ·/)).toBeNull();
  });

  it("shows one harga when every reference has the same Total per satuan", () => {
    const reference = (id: string, material?: string, service?: string): CalculatorReference => ({
      item: {
        id,
        documentId: `doc-${id}`,
        documentName: `OE-${id}.xlsx`,
        description: "Pengecatan tangki",
        functionName: "Asset Operation Kalimantan",
        period: "2025",
        unit: "m2",
        ...(material === undefined ? {} : { material }),
        ...(service === undefined ? {} : { service }),
        source: "OE · 1.1",
        comparable: false,
      },
    });
    const model = {
      description: "Pengecatan tangki",
      unit: "m²",
      units: ["m²"],
      quantity: "1",
      quantityError: "",
      canCalculate: true,
      busy: false,
      estimate: {
        id: "estimate-1",
        description: "Pengecatan tangki",
        unit: "m²",
        quantity: "1",
        referenceIds: ["a", "b"],
        material: "30000",
        service: "60000",
        unitPrice: "90000",
        totalMaterial: "30000",
        totalService: "60000",
        total: "90000",
        createdAt: "2026-12-06T00:00:00.000Z",
      },
      // 60.000 + 30.000, and 90.000 of Jasa alone with no Material.
      references: [reference("a", "60000", "30000"), reference("b", undefined, "90000")],
      similarCandidates: [],
      similarUnavailable: false,
      noMatch: false,
      error: "",
    } as unknown as CalculatorModel;
    render(
      <MemoryRouter>
        <CalculatorView {...model} />
      </MemoryRouter>,
    );
    expect(within(result()).getByText("2 acuan · Rp90.000 / m²")).toBeInTheDocument();
    // Without Volume or Kelompok, a reference still shows, those parts left empty.
    expect(
      within(within(references()).getAllByRole("row")[1])
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["OE-a.xlsxPengecatan tangki", "2025", "", "Rp60.000", "Rp30.000", "Rp90.000"]);
  });

  it("shows every harga in whole Rupiah, rounding half up, however many decimals it has", () => {
    const reference = (id: string, material: string, service?: string): CalculatorReference => ({
      item: {
        id,
        documentId: `doc-${id}`,
        documentName: `OE-${id}.xlsx`,
        description: "Bekisting",
        functionName: "Asset Operation Kalimantan",
        period: "2025",
        unit: "m2",
        material,
        ...(service === undefined ? {} : { service }),
        source: "OE · 1.1",
        comparable: false,
      },
    });
    // Harga Satuan from an OE that divides a total by its Volume, as production holds them.
    const model = {
      description: "Bekisting",
      unit: "m²",
      units: ["m²"],
      quantity: "100",
      quantityError: "",
      canCalculate: true,
      busy: false,
      estimate: {
        id: "estimate-1",
        description: "Bekisting",
        unit: "m²",
        quantity: "100",
        referenceIds: ["a", "b"],
        material: "270245.090711044",
        service: "200000",
        unitPrice: "470245.090711044",
        totalMaterial: "27024509.0711044",
        totalService: "20000000",
        total: "47024509.0711044",
        createdAt: "2026-12-06T00:00:00.000Z",
      },
      references: [
        reference("a", "351810.577506782"),
        reference("b", "590903.479649953", "200000.2"),
      ],
      similarCandidates: [],
      similarUnavailable: false,
      noMatch: false,
      error: "",
    } as unknown as CalculatorModel;
    render(
      <MemoryRouter>
        <CalculatorView {...model} />
      </MemoryRouter>,
    );
    expect(line("Harga satuan acuan")).toHaveTextContent("Rp470.245 / m²");
    expect(within(result()).getByText("2 acuan · Rp351.811 – Rp790.904 / m²")).toBeInTheDocument();
    expect(line("Material / m²")).toHaveTextContent("Rp270.245");
    expect(line("Jasa / m²")).toHaveTextContent("Rp200.000");
    expect(within(result()).getByText("100 m² × Rp470.245 / m²")).toBeInTheDocument();
    expect(within(result()).getByText("Rp47.024.509", { selector: "strong" })).toBeInTheDocument();
    expect(line("Total material")).toHaveTextContent("Rp27.024.509");
    expect(line("Total jasa")).toHaveTextContent("Rp20.000.000");
    expect(
      within(references())
        .getAllByRole("row")
        .slice(1)
        .map((row) =>
          within(row)
            .getAllByRole("cell")
            .slice(3)
            .map((cell) => cell.textContent),
        ),
    ).toEqual([
      ["Rp351.811", "–", "Rp351.811"],
      ["Rp590.903", "Rp200.000", "Rp790.904"],
    ]);
  });

  /** Types an uraian, chooses its Satuan and quantity, and presses Hitung estimasi. */
  const estimateFor = async (description: string, unit: string, quantity = "1") => {
    screen.getByRole("combobox", { name: "Satuan" }).focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(screen.getByRole("option", { name: unit }));
    await userEvent.clear(screen.getByLabelText("Uraian pekerjaan"));
    await userEvent.type(screen.getByLabelText("Uraian pekerjaan"), description);
    await userEvent.clear(screen.getByLabelText("Kuantitas"));
    await userEvent.type(screen.getByLabelText("Kuantitas"), quantity);
    await userEvent.click(screen.getByRole("button", { name: "Hitung estimasi" }));
  };
  /** The mock runtime without its pause before each estimate, for tests that estimate twice. */
  const withoutPause = (runtime: ReturnType<typeof createLocalRuntime>) => ({
    ...runtime,
    delay: async () => {},
  });
  const uraianOf = (table: HTMLElement) =>
    within(table)
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell")[0].textContent);

  it("lists the Acuan Mirip of words that find nothing, and prices with them once used", async () => {
    const runtime = createLocalRuntime(true, true),
      service = createTestSession(true, false, runtime);
    renderBank(withoutPause(runtime), "/bank/kalkulator");
    await estimateFor("katup gerbang 6 inci", "bh", "2");
    const similar = await screen.findByRole("table", { name: "4 acuan mirip" });
    // Two uraian of 2 references each; the 8 inci and the Tee are left out.
    expect(uraianOf(similar)).toEqual([
      expect.stringContaining("Gate valve 150# diameter 6 inci"),
      expect.stringContaining("Gate valve 150# diameter 6 inci"),
      expect.stringContaining("Gate valve ANSI 150 flanged dia. 6 inci"),
      expect.stringContaining("Gate valve ANSI 150 flanged dia. 6 inci"),
    ]);
    for (const header of ["Sumber", "Tahun", "Material / bh", "Jasa / bh", "Total / bh"])
      expect(within(similar).getByRole("columnheader", { name: header })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Hasil estimasi" })).toBeNull();
    expect(screen.queryByText("Tidak ada acuan harga yang cocok.")).toBeNull();
    expect(service.getState().estimates).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: "Pakai acuan mirip" }));
    // Material (13.467.600 + 15.210.000) / 2, Jasa (796.900 + 821.800) / 2.
    await waitFor(() => expect(line("Harga satuan acuan")).toHaveTextContent("Rp15.148.150 / bh"));
    expect(
      within(result()).getByText("4 acuan · Rp12.876.000 – Rp16.446.700 / bh"),
    ).toBeInTheDocument();
    expect(within(result()).getByText("Rp30.296.300", { selector: "strong" })).toBeInTheDocument();
    expect(uraianOf(references())).toEqual(Array(4).fill(expect.stringContaining("6 inci mirip")));
    // The button is gone, so the keyboard goes on from the Acuan harga that now hold them.
    expect(screen.getByRole("heading", { name: "Acuan harga" })).toHaveFocus();
    expect(screen.queryByRole("table", { name: /acuan mirip/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pakai acuan mirip" })).toBeNull();
    const kept = service.getState().estimates[0];
    expect(kept.similarIds).toEqual(kept.referenceIds);
    expect(document.body.textContent).not.toMatch(/\bAI\b|prediksi|skor|%/i);
  });

  it("keeps the mirip labels of a result opened again, until the uraian changes", async () => {
    const runtime = createLocalRuntime(true, true),
      service = createTestSession(true, false, runtime);
    await service.estimate({
      description: "katup gerbang 6 inci",
      unit: "bh",
      quantity: "2",
      useSimilar: true,
    });
    renderBank(runtime, "/bank/kalkulator");
    expect(uraianOf(references())).toEqual(Array(4).fill(expect.stringContaining("6 inci mirip")));
    // Changing the uraian goes back to before Pakai acuan mirip: no price yet.
    await userEvent.type(screen.getByLabelText("Uraian pekerjaan"), " baja");
    expect(screen.queryByRole("region", { name: "Hasil estimasi" })).toBeNull();
    expect(screen.queryByText("mirip")).toBeNull();
  });

  it.each([
    ["lampu tahan ledak", "bh", "5 acuan mirip", "Lampu LED kedap ledakan 40 W"],
    [
      "sewa kantor lapangan",
      "ls",
      "1 acuan mirip",
      "Kantor lapangan dan gudang material sementara",
    ],
    ["pipa 4 inch", "m", "3 acuan mirip", "Pipa PVC diameter 4 inci"],
  ])("lists %s (%s) as %s", async (description, unit, title, uraian) => {
    renderBank(withoutPause(createLocalRuntime(true, true)), "/bank/kalkulator");
    await estimateFor(description, unit);
    const similar = await screen.findByRole("table", { name: title });
    const rows = uraianOf(similar);
    expect(rows).toHaveLength(Number(title.split(" ")[0]));
    expect(rows).toEqual(rows.map(() => expect.stringContaining(uraian)));
    expect(screen.getByRole("button", { name: "Pakai acuan mirip" })).toBeEnabled();
  });

  it("finds no Acuan Mirip for other words, nor once the words find 3 references", async () => {
    renderBank(withoutPause(createLocalRuntime(true, true)), "/bank/kalkulator");
    await estimateFor("genset", "unit");
    expect(await screen.findByText("Tidak ada acuan harga yang cocok.")).toBeInTheDocument();
    expect(screen.queryByText(/acuan mirip/i)).toBeNull();
    await estimateFor("pengecatan tangki", "m²", "10");
    await waitFor(() => expect(line("Harga satuan acuan")).toHaveTextContent("Rp94.400 / m²"));
    expect(screen.queryByText(/acuan mirip/i)).toBeNull();
  });

  /**
   * The Kalkulator with a server that answers as the mock runtime does, then adds two Acuan Mirip,
   * or none because its search by meaning failed.
   */
  const renderWithSimilar = (unavailable: boolean) => {
    const runtime = createLocalRuntime(true, true);
    const real = runtime.historicalPrices.gateway.estimate;
    const near = runtime.historicalPrices.queries
      .getSnapshot()
      .historicalItems.filter((item) => item.description === "Direksi keet dan gudang sementara")
      .slice(0, 2);
    const estimate: typeof real = async (input) => ({
      ...(await real(input).catch(() => ({ similarCandidates: [], similarUnavailable: false }))),
      similarCandidates: unavailable ? [] : near,
      similarUnavailable: unavailable,
    });
    renderBank(
      {
        ...withoutPause(runtime),
        historicalPrices: {
          ...runtime.historicalPrices,
          gateway: { ...runtime.historicalPrices.gateway, estimate },
        },
      },
      "/bank/kalkulator",
    );
  };

  it("adds +N acuan mirip under a harga from 1 or 2 references", async () => {
    renderWithSimilar(false);
    await estimateFor("kalibrasi instrumen level", "ls");
    await waitFor(() => expect(line("Harga satuan acuan")).toHaveTextContent("Rp7.014.100 / ls"));
    const similar = screen.getByRole("table", { name: "+2 acuan mirip" });
    expect(uraianOf(similar)).toEqual([
      expect.stringContaining("Direksi keet dan gudang sementara"),
      expect.stringContaining("Direksi keet dan gudang sementara"),
    ]);
    expect(within(result()).getByText("1 acuan")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pakai acuan mirip" })).toBeEnabled();
  });

  it("says Acuan mirip tidak tersedia under a harga from the words alone", async () => {
    renderWithSimilar(true);
    await estimateFor("kalibrasi instrumen level", "ls");
    expect(await screen.findByText("Acuan mirip tidak tersedia")).toBeInTheDocument();
    expect(line("Harga satuan acuan")).toHaveTextContent("Rp7.014.100 / ls");
    expect(screen.queryByRole("table", { name: /acuan mirip/ })).toBeNull();
  });

  it("says Acuan mirip tidak tersedia when the words find nothing either", async () => {
    renderWithSimilar(true);
    await estimateFor("genset", "unit");
    expect(await screen.findByText("Tidak ada acuan harga yang cocok.")).toBeInTheDocument();
    expect(screen.getByText("Acuan mirip tidak tersedia")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Hasil estimasi" })).toBeNull();
  });

  it("refuses a quantity that is not a number and keeps the earlier result", async () => {
    const runtime = createLocalRuntime(true, true),
      service = createTestSession(true, false, runtime);
    const before = structuredClone(service.getState().estimates);
    renderBank(runtime, "/bank/kalkulator");
    await userEvent.clear(screen.getByLabelText("Kuantitas"));
    await userEvent.type(screen.getByLabelText("Kuantitas"), "sepuluh");
    await userEvent.click(screen.getByRole("button", { name: "Hitung estimasi" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Isi dengan angka");
    expect(screen.getByLabelText("Kuantitas")).toBeInvalid();
    expect(service.getState().estimates).toEqual(before);
    expect(result()).toBeInTheDocument();
  });

  it("empties everything with Reset and goes back to Bank Data OE", async () => {
    const runtime = createLocalRuntime(true, true);
    renderBank(runtime, "/bank/kalkulator");
    await userEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getByLabelText("Uraian pekerjaan")).toHaveValue("");
    expect(screen.getByLabelText("Kuantitas")).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Satuan" })).toHaveTextContent("Pilih satuan");
    expect(screen.queryByRole("region", { name: "Hasil estimasi" })).toBeNull();
    expect(screen.getByRole("button", { name: "Hitung estimasi" })).toBeDisabled();
    await userEvent.click(screen.getByRole("link", { name: "Bank Data OE" }));
    expect(location()).toBe("/bank");
  });
});

describe("OE Historis read by the server", () => {
  it.each([
    ["the browser", undefined, "XLSX · maksimal 10 MiB"],
    ["the server", 50 * 1024 * 1024, "XLSX, XLSM, XLS · maks. 50 MiB"],
  ])("says which workbooks %s takes and how large", async (_, historicalMaxBytes, words) => {
    const runtime = createLocalRuntime();
    Object.assign(runtime.historicalPrices.gateway, { historicalMaxBytes });
    renderBank(runtime);
    await userEvent.click(screen.getByRole("button", { name: "Tambah OE Historis" }));
    const dialog = screen.getByRole("dialog", { name: "Tambah OE Historis" });
    expect(within(dialog).getByText(words)).toBeVisible();
  });

  it("reads the same file again on Coba lagi after the server could not read it", async () => {
    const runtime = createLocalRuntime();
    const gateway = runtime.historicalPrices.gateway;
    const read = vi
      .spyOn(gateway, "uploadHistorical")
      .mockRejectedValueOnce(new DomainError(SPREADSHEET_NOT_READ, "Berkas belum bisa dibaca."));
    renderBank(runtime);
    await userEvent.click(screen.getByRole("button", { name: "Tambah OE Historis" }));
    const dialog = screen.getByRole("dialog", { name: "Tambah OE Historis" });
    const file = xlsx("OE-Historis-2024.xlsx");
    await userEvent.upload(within(dialog).getByLabelText("Pilih OE historis"), file);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Berkas belum bisa dibaca.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Coba lagi" }));
    await screen.findByRole("heading", { name: "Review dokumen historis" });
    expect(read).toHaveBeenCalledTimes(2);
    expect(read.mock.calls[1][0]).toBe(file);
  });

  it("offers no Coba lagi when the file itself is refused", async () => {
    const runtime = createLocalRuntime(true, true);
    renderBank(runtime);
    await userEvent.click(screen.getByRole("button", { name: "Tambah OE Historis" }));
    const dialog = screen.getByRole("dialog", { name: "Tambah OE Historis" });
    await userEvent.upload(
      within(dialog).getByLabelText("Pilih OE historis"),
      xlsx("OE-Historis-2025.xlsx"),
    );
    await within(dialog).findByRole("alert");
    expect(within(dialog).queryByRole("button", { name: "Coba lagi" })).toBeNull();
  });

  it("shows the reader's sheet warnings and each Item's labels in the Draft review", async () => {
    const item = (description: string, checks?: string[]): HistoricalItem => ({
      id: description,
      documentId: "hist-1",
      documentName: "Arsip 2019.xlsx",
      description,
      functionName: "",
      period: "",
      unit: "ls",
      material: "1500000",
      source: "RAB · B5",
      comparable: false,
      ...(checks ? { checks } : {}),
    });
    const draft = {
      id: "hist-1",
      name: "Arsip 2019.xlsx",
      revision: 1,
      status: "REVIEW_REQUIRED",
      warnings: ["Berkas ini tampak seperti Rincian Penawaran, bukan OE."],
      sources: [],
      historicalItems: [
        item("Mobilisasi alat", ["Volume × harga Material ≠ jumlah"]),
        item("Galian tanah"),
      ],
    } as unknown as DocumentRecord;
    render(
      <HistoricalDraft
        functionName=""
        setFunctionName={() => undefined}
        period=""
        setPeriod={() => undefined}
        busy=""
        draft={draft}
        saveDraft={async () => undefined}
        confirmDraft={async () => undefined}
        publishDraft={async () => undefined}
      />,
    );
    expect(
      screen.getByText("Berkas ini tampak seperti Rincian Penawaran, bukan OE."),
    ).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Harga dokumen historis" });
    const labelled = within(table).getByText("Mobilisasi alat").closest("tr")!;
    expect(labelled).toHaveTextContent("Volume × harga Material ≠ jumlah");
    expect(within(table).getByText("Galian tanah").closest("tr")).not.toHaveTextContent("≠");
    // Perlu dicek keeps only the labelled Items.
    const show = screen.getByRole("group", { name: "Tampilkan" });
    expect(within(show).getByRole("button", { name: "Semua 2" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(within(show).getByRole("button", { name: "Perlu dicek 1" }));
    expect(within(table).queryByText("Galian tanah")).toBeNull();
    expect(within(table).getByText("Mobilisasi alat")).toBeInTheDocument();
    await userEvent.click(within(show).getByRole("button", { name: "Semua 2" }));
    expect(within(table).getByText("Galian tanah")).toBeInTheDocument();
  });
});
