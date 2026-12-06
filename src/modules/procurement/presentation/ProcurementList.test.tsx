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
/** A row shows the name of its Pengadaan and nothing else. */
const rowNames = () => rows().map((row) => row.textContent);
const row = (name: string) => rows().find((r) => r.textContent === name)!;
const sortButton = (name: string) =>
  within(within(list()).getByRole("group", { name: "Urutkan pengadaan" })).getByRole("button", {
    name,
  });
/** The fold buttons heading each Fungsi in Per Fungsi, by name. */
const groupHeads = () =>
  within(list())
    .queryAllByRole("button")
    .filter((button) => button.hasAttribute("aria-expanded"));
const groupHead = (name: string) =>
  within(list()).getByRole("button", { name: new RegExp(`^${name} \\d+ pengadaan$`) });
/** The Pengadaan listed under one Fungsi, named by the full Fungsi name. */
const groupRows = (fungsi: string) =>
  within(within(list()).getByRole("list", { name: fungsi }))
    .getAllByRole("button")
    .map((r) => r.textContent);
const arrow = (key: "ArrowDown" | "ArrowUp") =>
  act(async () => {
    fireEvent.keyDown(search(), { key });
  });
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
    const { procurements } = state();
    expect(rowNames()).toEqual([
      "Perbaikan Dermaga dan Pengecatan",
      "Perbaikan Sistem Proteksi Kebakaran",
      "Pengadaan dan Pemasangan Genset",
      "Pemeliharaan Tangki Timbun",
      "Penggantian Pipa Penyalur BBM Terminal",
      "Pengecatan Tangki Penyimpanan",
    ]);
    expect(within(list()).queryByText(/\d+ pengadaan$/)).toBeNull();
    expect(sortButton("Terbaru")).toHaveAttribute("aria-pressed", "true");
    expect(groupHeads()).toEqual([]);
    const first = procurements.find((p) => p.name === rowNames()[0])!;
    expect(rows()[0]).toHaveAttribute("aria-current", "true");
    expect(rows().map((r) => r.tabIndex)).toEqual(rows().map((_, i) => (i === 0 ? 0 : -1)));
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
    // The list row names the Pengadaan only; the Drafts show in the preview.
    expect(row("Perbaikan Dermaga dan Pengecatan")).toHaveTextContent(
      /^Perbaikan Dermaga dan Pengecatan$/,
    );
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

  it("groups by Fungsi with Per Fungsi, the newest group first, all open", () => {
    renderList();
    fireEvent.click(sortButton("Per Fungsi"));
    expect(location()).toBe("/pengadaan?urut=fungsi");
    expect(sortButton("Per Fungsi")).toHaveAttribute("aria-pressed", "true");
    expect(sortButton("Terbaru")).toHaveAttribute("aria-pressed", "false");
    expect(groupHeads().map((head) => head.textContent)).toEqual([
      "Sepinggan Group1 pengadaan",
      "HSSE1 pengadaan",
      "Distribution Reliability & Engineering1 pengadaan",
      "Asset Operation2 pengadaan",
      "Supply & Distribution1 pengadaan",
    ]);
    expect(groupHeads().map((head) => head.getAttribute("aria-expanded"))).toEqual(
      Array(5).fill("true"),
    );
    // The short name fits; the full name is on hover.
    expect(groupHead("Asset Operation")).toHaveAttribute("title", "Asset Operation Kalimantan");
    // Terbaru inside a group.
    expect(groupRows("Asset Operation Kalimantan")).toEqual([
      "Pemeliharaan Tangki Timbun",
      "Pengecatan Tangki Penyimpanan",
    ]);
    expect(rowNames()).toEqual([
      "Perbaikan Dermaga dan Pengecatan",
      "Perbaikan Sistem Proteksi Kebakaran",
      "Pengadaan dan Pemasangan Genset",
      "Pemeliharaan Tangki Timbun",
      "Pengecatan Tangki Penyimpanan",
      "Penggantian Pipa Penyalur BBM Terminal",
    ]);
    fireEvent.click(sortButton("Terbaru"));
    expect(location()).toBe("/pengadaan");
    expect(groupHeads()).toEqual([]);
  });

  it("opens on the order in ?urut= and on Terbaru for anything else", () => {
    renderList("/pengadaan?urut=fungsi");
    expect(sortButton("Per Fungsi")).toHaveAttribute("aria-pressed", "true");
    expect(groupHeads()).toHaveLength(5);
    cleanup();
    renderList("/pengadaan?urut=fungsi-lama");
    expect(sortButton("Terbaru")).toHaveAttribute("aria-pressed", "true");
    expect(groupHeads()).toEqual([]);
  });

  it("folds a Fungsi and keeps its chosen Pengadaan in the preview and the URL", () => {
    renderList("/pengadaan?urut=fungsi&pilih=proc-tank");
    const head = groupHead("Asset Operation");
    fireEvent.click(head);
    expect(head).toHaveAttribute("aria-expanded", "false");
    expect(within(list()).queryByRole("list", { name: "Asset Operation Kalimantan" })).toBeNull();
    expect(rowNames()).not.toContain("Pengecatan Tangki Penyimpanan");
    expect(location()).toBe("/pengadaan?urut=fungsi&pilih=proc-tank");
    expect(within(preview()).getByRole("heading", { level: 2 })).toHaveTextContent(
      "Pengecatan Tangki Penyimpanan",
    );
    // A switch of order keeps the choice too.
    fireEvent.click(sortButton("A–Z"));
    expect(location()).toBe("/pengadaan?urut=nama&pilih=proc-tank");
    expect(row("Pengecatan Tangki Penyimpanan")).toHaveAttribute("aria-current", "true");
    fireEvent.click(sortButton("Per Fungsi"));
    fireEvent.click(groupHead("Asset Operation"));
    expect(groupHead("Asset Operation")).toHaveAttribute("aria-expanded", "true");
    expect(groupRows("Asset Operation Kalimantan")).toHaveLength(2);
  });

  it("searches before grouping and shows only the Fungsi with results", () => {
    renderList("/pengadaan?urut=fungsi");
    fireEvent.change(search(), { target: { value: "Pengecatan" } });
    expect(groupHeads().map((head) => head.textContent)).toEqual([
      "Sepinggan Group1 pengadaan",
      "Asset Operation1 pengadaan",
    ]);
    expect(rowNames()).toEqual([
      "Perbaikan Dermaga dan Pengecatan",
      "Pengecatan Tangki Penyimpanan",
    ]);
    fireEvent.change(search(), { target: { value: "tidak-ada-hasil" } });
    expect(within(list()).getByText("Pengadaan tidak ditemukan")).toBeInTheDocument();
    expect(groupHeads()).toEqual([]);
  });

  it("moves ↑/↓ in the order shown by Fungsi and skips folded groups", async () => {
    renderList("/pengadaan?urut=fungsi&pilih=proc-tangki-timbun");
    // Inside Asset Operation: Pengecatan Tangki comes next, before Supply & Distribution.
    await arrow("ArrowDown");
    expect(row("Pengecatan Tangki Penyimpanan")).toHaveAttribute("aria-current", "true");
    await arrow("ArrowDown");
    expect(row("Penggantian Pipa Penyalur BBM Terminal")).toHaveAttribute("aria-current", "true");

    fireEvent.click(groupHead("Asset Operation"));
    await arrow("ArrowUp");
    expect(row("Pengadaan dan Pemasangan Genset")).toHaveAttribute("aria-current", "true");
    await arrow("ArrowDown");
    expect(row("Penggantian Pipa Penyalur BBM Terminal")).toHaveAttribute("aria-current", "true");
  });

  it("keeps one Tab stop in the rows while the chosen Pengadaan is folded away", () => {
    renderList("/pengadaan?urut=fungsi&pilih=proc-tank");
    fireEvent.click(groupHead("Asset Operation"));
    expect(rows().filter((r) => r.tabIndex === 0)).toEqual([
      row("Perbaikan Dermaga dan Pengecatan"),
    ]);
    expect(rows().some((r) => r.hasAttribute("aria-current"))).toBe(false);
  });

  it("moves ↑/↓ from a group head and takes the focus to the row", async () => {
    renderList("/pengadaan?urut=fungsi&pilih=proc-genset");
    const head = groupHead("Asset Operation");
    fireEvent.click(head);
    head.focus();
    await act(async () => {
      fireEvent.keyDown(head, { key: "ArrowDown" });
      await new Promise(requestAnimationFrame);
    });
    expect(row("Penggantian Pipa Penyalur BBM Terminal")).toHaveAttribute("aria-current", "true");
    expect(row("Penggantian Pipa Penyalur BBM Terminal")).toHaveFocus();
  });

  it("moves on from a chosen Pengadaan whose group is folded", async () => {
    renderList("/pengadaan?urut=fungsi&pilih=proc-tangki-timbun");
    fireEvent.click(groupHead("Asset Operation"));
    await arrow("ArrowDown");
    expect(row("Penggantian Pipa Penyalur BBM Terminal")).toHaveAttribute("aria-current", "true");
    fireEvent.click(groupHead("Asset Operation"));
    fireEvent.click(row("Pemeliharaan Tangki Timbun"));
    fireEvent.click(groupHead("Asset Operation"));
    await arrow("ArrowUp");
    expect(row("Pengadaan dan Pemasangan Genset")).toHaveAttribute("aria-current", "true");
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
