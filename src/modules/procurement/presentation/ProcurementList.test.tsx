import userEvent from "@testing-library/user-event";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { ApplicationProviders } from "../../../app/providers/ApplicationProviders";
import { PRICE_GROUP } from "../../../infrastructure/local/fixtures/synthetic/price-files";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import { createTestApplication as createApplication } from "../../../testing/application";
import { ToastProvider } from "../../../shared/ui/toast-provider";
import { ProcurementList } from "./ProcurementList";

afterEach(cleanup);

function Location() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search}</output>;
}

function renderList(path = "/pengadaan") {
  const runtime = createLocalRuntime(true, true);
  const application = createApplication(runtime);
  render(
    <MemoryRouter initialEntries={[path]}>
      <ApplicationProviders application={application}>
        <ToastProvider>
          <Routes>
            <Route path="/pengadaan" element={<ProcurementList />} />
            <Route path="/pengadaan/:id" element={<h1>Detail</h1>} />
          </Routes>
          <Location />
        </ToastProvider>
      </ApplicationProviders>
    </MemoryRouter>,
  );
  return { application, runtime, state: () => runtime.procurement.queries.getSnapshot() };
}

const list = () => screen.getByRole("region", { name: "Daftar pengadaan" });
const preview = () => screen.getByRole("region", { name: "Pratinjau pengadaan" });
const rows = () =>
  within(list())
    .getAllByRole("listitem")
    .map((item) => within(item).getByRole("button"));
const rowNames = () => rows().map((row) => row.querySelector("strong")!.textContent);
const row = (name: string) => rows().find((r) => r.querySelector("strong")!.textContent === name)!;
const location = () => screen.getByTestId("location").textContent;
const search = () => within(list()).getByRole("textbox", { name: "Cari pengadaan" });
const stageItems = () =>
  within(within(preview()).getByRole("list", { name: "Tahap Kerja" })).getAllByRole("listitem");
const proceed = () => within(preview()).queryByRole("link", { name: "Lanjutkan" });
/** The text of every cell in each row of the preview's Vendor table. */
const vendorCells = () =>
  within(within(preview()).getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((tr) =>
      within(tr)
        .getAllByRole("cell")
        .map((td) => td.textContent),
    );
/** The link of each Tahap Kerja to its stage, named by the stage and its note. */
const stageLinks = () =>
  stageItems().map((item) =>
    within(item)
      .getAllByRole("link")
      .find((link) => link.textContent !== "Lanjutkan")!,
  );

describe("Daftar pengadaan", () => {
  it("lists every Pengadaan by latest activity and previews the first one", () => {
    const { state } = renderList();
    const { procurements, vendors } = state();
    expect(rows()).toHaveLength(procurements.length);
    expect(within(list()).getByText(`${procurements.length} pengadaan`)).toBeInTheDocument();
    const first = procurements.find((p) => p.name === rowNames()[0])!;
    expect(rows()[0]).toHaveAttribute("aria-current", "true");
    expect(rows().map((r) => r.tabIndex)).toEqual(rows().map((_, i) => (i === 0 ? 0 : -1)));
    expect(rows()[0]).toHaveTextContent(
      `${first.number} · ${vendors.filter((v) => v.procurementId === first.id).length} Vendor`,
    );
    expect(within(preview()).getByRole("heading", { level: 2 })).toHaveTextContent(first.name);
    expect(within(preview()).getByRole("link", { name: "Buka Pengadaan" })).toHaveAttribute(
      "href",
      `/pengadaan/${first.id}`,
    );
    expect(search()).toHaveAttribute("data-workspace-search");
  });

  it("sorts by name with A–Z and keeps the choice in the URL", () => {
    renderList();
    const byName = [...rowNames()].sort((a, b) => a!.localeCompare(b!, "id"));
    fireEvent.click(screen.getByRole("button", { name: "A–Z" }));
    expect(rowNames()).toEqual(byName);
    expect(screen.getByRole("button", { name: "A–Z" })).toHaveAttribute("aria-pressed", "true");
    expect(location()).toContain("urut=nama");
    fireEvent.click(screen.getByRole("button", { name: "Terbaru" }));
    expect(location()).not.toContain("urut");
  });

  it("finds a Pengadaan through its Vendor and documents, and can clear the search", () => {
    const { state } = renderList();
    const { procurements, vendors, documents } = state();
    const genset = procurements.find((p) => p.id === "proc-genset")!;
    for (const query of [
      vendors.find((v) => v.procurementId === genset.id)!.name,
      documents.find((d) => d.procurementId === genset.id)!.name,
    ]) {
      fireEvent.change(search(), { target: { value: query } });
      expect(rowNames()).toEqual([genset.name]);
    }
    fireEvent.change(search(), { target: { value: "tidak-ada-hasil" } });
    expect(within(list()).getByText("Pengadaan tidak ditemukan")).toBeInTheDocument();
    expect(within(list()).queryByText(/\d+ pengadaan$/)).not.toBeInTheDocument();
    fireEvent.click(within(list()).getAllByRole("button", { name: "Hapus pencarian" })[0]);
    expect(rows()).toHaveLength(procurements.length);
    expect(location()).not.toContain("cari");
  });

  it("selects with a click or ↑/↓ and opens with Enter or a double click", async () => {
    const { state } = renderList();
    const names = rowNames();
    const id = (name: string) => state().procurements.find((p) => p.name === name)!.id;
    fireEvent.click(row(names[2]!));
    expect(location()).toBe(`/pengadaan?pilih=${id(names[2]!)}`);
    expect(within(preview()).getByRole("heading", { level: 2 })).toHaveTextContent(names[2]!);

    await act(async () => {
      fireEvent.keyDown(search(), { key: "ArrowDown" });
    });
    expect(row(names[3]!)).toHaveAttribute("aria-current", "true");
    await act(async () => {
      fireEvent.keyDown(search(), { key: "ArrowUp" });
      fireEvent.keyDown(search(), { key: "ArrowUp" });
    });
    expect(row(names[1]!)).toHaveAttribute("aria-current", "true");

    fireEvent.keyDown(row(names[1]!), { key: "Enter" });
    expect(location()).toBe(`/pengadaan/${id(names[1]!)}`);
  });

  it("opens a Pengadaan with a double click", () => {
    const { state } = renderList();
    const name = rowNames()[4]!;
    fireEvent.doubleClick(row(name));
    expect(location()).toBe(`/pengadaan/${state().procurements.find((p) => p.name === name)!.id}`);
  });

  it("shows the documents to review and the Tahap Kerja of a Pengadaan without results", () => {
    const { state } = renderList("/pengadaan?pilih=proc-dermaga");
    const { documents, vendors } = state();
    const pending = documents.filter(
      (d) =>
        d.procurementId === "proc-dermaga" &&
        !d.supersededBy &&
        !d.removedAt &&
        d.status !== "CONFIRMED",
    ).length;
    const vendorCount = vendors.filter((v) => v.procurementId === "proc-dermaga").length;
    expect(row("Perbaikan Dermaga dan Pengecatan")).toHaveTextContent(`${pending} Draft`);
    const [documentStage, heaStage, priceStage] = stageItems();
    expect(documentStage).toHaveTextContent(`Dokumen${pending} dari ${pending} perlu diperiksa`);
    expect(heaStage).toHaveTextContent("HEAButuh Form A5 terkonfirmasi");
    expect(priceStage).toHaveTextContent("Harga TimpangButuh OE terkonfirmasi");
    expect(within(preview()).queryByText("Identitas & vendor")).toBeNull();
    expect(within(preview()).queryByText(/Pengadaan selesai/i)).toBeNull();
    const table = within(preview()).getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(vendorCount + 1);
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["Vendor", "Form A5", "Rincian Penawaran"]);
    expect(within(preview()).queryByRole("list", { name: "Peringkat Vendor" })).toBeNull();
    expect(within(preview()).getByText("Belum ada Hasil Evaluasi HEA")).toBeInTheDocument();
  });

  it("says the state of every Vendor document in words", () => {
    renderList("/pengadaan?pilih=proc-dermaga");
    expect(vendorCells()).toEqual([
      ["PT Karang Bahari Wiratama", "Draft", "Draft"],
      ["CV Lumut Samudra Catindo", "Draft", "Draft"],
    ]);
  });

  it("titles each part of the preview, Vendor with its count", () => {
    renderList("/pengadaan?pilih=proc-genset");
    expect(
      within(preview())
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(["Vendor 2", "Hasil Evaluasi HEA", "OE", "Aktivitas terakhir"]);
  });

  it("marks a Seri in Peringkat Vendor and in the Vendor table", () => {
    renderList("/pengadaan?pilih=proc-tangki-timbun");
    const ranking = within(preview()).getByRole("list", { name: "Peringkat Vendor" });
    expect(
      within(ranking)
        .getAllByRole("listitem")
        .map((item) => item.textContent?.startsWith("1 · Seri")),
    ).toEqual([true, true, false]);
    // Only Form A5 is in: confirmed, with no Rincian Penawaran yet.
    expect(vendorCells()).toEqual([
      ["PT Sungai Lebar Rekatama", "Terkonfirmasi", "Belum ada", "1 · Seri"],
      ["PT Kayu Ara Teknindo", "Terkonfirmasi", "Belum ada", "1 · Seri"],
      ["CV Bukit Lumpang Mandiri", "Terkonfirmasi", "Belum ada", "3"],
    ]);
  });

  it("says what is missing for a Pengadaan without Vendor, HEA or OE", () => {
    renderList("/pengadaan?pilih=proc-tank");
    for (const text of ["Belum ada Vendor", "Belum ada Hasil Evaluasi HEA", "Belum ada OE"])
      expect(within(preview()).getByText(text)).toBeInTheDocument();
    expect(within(preview()).queryByRole("table")).toBeNull();
  });

  it("leaves Hasil Evaluasi Harga Timpang to the Tahap Kerja strip", () => {
    const { state } = renderList("/pengadaan?pilih=proc-pipa-penyalur");
    expect(
      state().snapshots.some(
        (s) => s.procurementId === "proc-pipa-penyalur" && s.module === "PRICE_DEVIATION",
      ),
    ).toBe(true);
    expect(within(preview()).queryByRole("heading", { name: /Harga Timpang/ })).toBeNull();
    expect(within(preview()).getByRole("list", { name: "Tahap Kerja" })).toHaveTextContent(
      "Harga Timpang",
    );
  });

  it("starts the preview from the top when another Pengadaan is chosen", () => {
    renderList();
    preview().scrollTop = 400;
    fireEvent.click(row(rowNames()[2]!));
    expect(preview().scrollTop).toBe(0);
  });

  it("shows Peringkat Vendor of the latest Hasil Evaluasi HEA", () => {
    const { state } = renderList("/pengadaan?pilih=proc-genset");
    const hea = state()
      .snapshots.filter((s) => s.procurementId === "proc-genset" && s.module === "HEA")
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    const first = hea.rows.find((r) => r.rank === 1)!;
    const ranking = within(preview()).getByRole("list", { name: "Peringkat Vendor" });
    expect(within(ranking).getAllByRole("listitem")[0]).toHaveTextContent(`1${first.vendorName}`);
    expect(
      within(within(preview()).getByRole("table")).getByRole("columnheader", { name: "Peringkat" }),
    ).toBeInTheDocument();
    const stages = within(preview()).getByRole("list", { name: "Tahap Kerja" });
    expect(stages).toHaveTextContent("HEAHasil lengkap");
    expect(stages).toHaveTextContent("Harga TimpangButuh OE terkonfirmasi");
  });

  it("opens the add dialog from ?baru=1 and closes it without losing the search", () => {
    renderList("/pengadaan?cari=per&baru=1");
    const dialog = screen.getByRole("dialog", { name: "Tambah pengadaan" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(location()).toBe("/pengadaan?cari=per");
    fireEvent.click(screen.getByRole("button", { name: "Tambah pengadaan" }));
    expect(screen.getByRole("dialog", { name: "Tambah pengadaan" })).toBeInTheDocument();
  });

  it("creates a Pengadaan and opens it", async () => {
    const { state } = renderList("/pengadaan?baru=1");
    const dialog = screen.getByRole("dialog", { name: "Tambah pengadaan" });
    fireEvent.change(within(dialog).getByLabelText("Nama pengadaan"), {
      target: { value: "Pengadaan uji" },
    });
    expect(within(dialog).queryByLabelText("Nomor pengadaan")).not.toBeInTheDocument();
    const submit = within(dialog).getByRole("button", { name: "Buat pengadaan" });
    await act(async () => {
      fireEvent.click(submit);
    });
    expect(state().procurements.some((p) => p.name === "Pengadaan uji")).toBe(false);

    // jsdom lacks the scrolling and pointer capture the Radix dropdown calls.
    Element.prototype.scrollIntoView ??= () => {};
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.releasePointerCapture ??= () => {};
    const fungsi = within(dialog).getByRole("combobox", { name: "Fungsi" });
    fungsi.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(await screen.findByRole("option", { name: "IT Kalimantan" }));
    expect(fungsi).toHaveTextContent("IT Kalimantan");
    // Both checked is Barang/Jasa.
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Barang" }));
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Jasa" }));
    await act(async () => {
      fireEvent.click(submit);
    });
    const created = state().procurements.find((p) => p.name === "Pengadaan uji")!;
    expect(created).toMatchObject({ functionName: "IT Kalimantan", category: "Barang/Jasa" });
    // The number is made when the Pengadaan is saved, never typed.
    expect(created.number).toMatch(/^PRC-\d{4}-\d{3,}$/);
    expect(location()).toBe(`/pengadaan/${created.id}`);
  });

  it("links every Tahap Kerja to its stage and points Lanjutkan at the next one", () => {
    renderList("/pengadaan?pilih=proc-dermaga");
    expect(stageLinks().map((link) => link.getAttribute("href"))).toEqual([
      "/pengadaan/proc-dermaga?tab=dokumen",
      "/pengadaan/proc-dermaga?tab=hea",
      "/pengadaan/proc-dermaga?tab=harga",
    ]);
    // Every document still a Draft: Lanjutkan sits on Dokumen and opens it.
    expect(proceed()).toHaveAttribute("href", "/pengadaan/proc-dermaga?tab=dokumen");
    expect(within(stageItems()[0]).getByRole("link", { name: "Lanjutkan" })).toBe(proceed());
    // A locked stage still opens, and still shows its condition.
    expect(stageLinks()[1]).toHaveTextContent("HEAButuh Form A5 terkonfirmasi");
  });

  it("points Lanjutkan at HEA once every document is confirmed and HEA is not calculated", async () => {
    const { runtime } = renderList("/pengadaan?pilih=proc-dermaga");
    const documents = runtime.documents.gateway;
    const current = () =>
      runtime.procurement.queries
        .getSnapshot()
        .documents.filter((d) => d.procurementId === "proc-dermaga" && !d.supersededBy);
    await act(async () => {
      for (const d of current().filter((d) => d.kind === "FORM_A5"))
        await documents.confirmDocument(d.id, d.revision);
      const oe = current().find((d) => d.kind === "OE")!;
      const grouped = await runtime.priceDeviation.gateway.selectGroup(
        oe.id,
        PRICE_GROUP,
        oe.revision,
      );
      await documents.confirmDocument(grouped.id, grouped.revision);
      for (const offer of current().filter((d) => d.kind === "OFFER")) {
        const paired = await runtime.priceDeviation.gateway.selectGroup(
          offer.id,
          PRICE_GROUP,
          offer.revision,
        );
        await runtime.priceDeviation.gateway.confirmPairs(paired.id, paired.revision);
      }
    });
    expect(stageLinks()[0]).toHaveTextContent("DokumenTerkonfirmasi");
    expect(proceed()).toHaveAttribute("href", "/pengadaan/proc-dermaga?tab=hea");
    expect(within(stageItems()[1]).getByRole("link", { name: "Lanjutkan" })).toBe(proceed());
  });

  it("points Lanjutkan at Dokumen for a Pengadaan without documents", () => {
    renderList("/pengadaan?pilih=proc-tank");
    expect(stageItems()[0]).toHaveTextContent("DokumenBelum ada dokumen");
    expect(proceed()).toHaveAttribute("href", "/pengadaan/proc-tank?tab=dokumen");
  });

  it("shows no Lanjutkan when every Tahap Kerja is done", () => {
    renderList("/pengadaan?pilih=proc-pipa-penyalur");
    expect(proceed()).toBeNull();
    expect(within(preview()).getByRole("link", { name: "Buka Pengadaan" })).toHaveAttribute(
      "href",
      "/pengadaan/proc-pipa-penyalur",
    );
  });
});
