import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { transferableAbortController } from "node:util";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApplicationProviders } from "../../../app/providers/ApplicationProviders";
import { createHttpClient } from "../../../infrastructure/http/client";
import { oeWorkspaceServerModule } from "../../../infrastructure/http/oe-workspace";
import { procurementServerModule } from "../../../infrastructure/http/procurement";
import { createServerRuntime } from "../../../infrastructure/http/runtime";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import WorkspacePickerPage from "../../../pages/bank/WorkspacePickerPage";
import { ToastProvider } from "../../../shared/ui/toast-provider";
import { createTestApplication as createApplication } from "../../../testing/application";
import BankPage from "./BankPage";
import OeWorkspacePage from "./OeWorkspacePage";
import { parseOwnerEstimate } from "../../../infrastructure/owner-estimate/parser";

// The Node Request constructor requires a Node AbortSignal rather than jsdom's.
beforeEach(() => vi.stubGlobal("AbortController", transferableAbortController().constructor));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
beforeAll(() => {
  // jsdom lacks the scrolling and pointer capture the Radix dropdown calls.
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  // The OE file Selesaikan OE puts in is opened through an object URL.
  URL.createObjectURL ??= () => "blob:oe";
});

const TANK = "proc-tank";

function renderBank(path: string, runtime = createLocalRuntime(true, true)) {
  const downloads: { bytes: Uint8Array<ArrayBuffer>; fileName: string }[] = [];
  runtime.historicalPrices.workbook = {
    ...runtime.historicalPrices.workbook,
    download: (bytes, fileName) => downloads.push({ bytes, fileName }),
  };
  const router = createMemoryRouter(
    [
      { path: "/bank", element: <BankPage /> },
      { path: "/bank/workspace", element: <WorkspacePickerPage /> },
      { path: "/bank/workspace/:procurementId", element: <OeWorkspacePage /> },
    ],
    { initialEntries: [path] },
  );
  render(
    <ApplicationProviders application={createApplication(runtime)}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </ApplicationProviders>,
  );
  const drafts = () => runtime.historicalPrices.queries.getSnapshot().workspaceDrafts;
  const documents = () => runtime.historicalPrices.queries.getSnapshot().documents;
  return { router, drafts, documents, downloads, path: () => router.state.location.pathname };
}

const table = () => screen.getByRole("table", { name: "Rincian estimasi" });
/** Number and uraian of every row, as the table reads. */
const rows = () =>
  within(table())
    .getAllByRole("row")
    .slice(1)
    .map((row) => {
      const cells = within(row).queryAllByRole("cell");
      return (
        cells[0]?.querySelector(".oew-num")?.textContent +
        " " +
        cells[0]?.querySelector(".oew-text")?.textContent
      );
    });

async function addRow(description: string, quantity?: string, unit?: string) {
  await userEvent.type(
    screen.getByRole("textbox", { name: /Uraian pekerjaan|Nama kelompok/ }),
    description,
  );
  if (quantity) await userEvent.type(screen.getByRole("textbox", { name: "Kuantitas" }), quantity);
  if (unit) await userEvent.type(screen.getByRole("combobox", { name: "Satuan" }), unit);
  await userEvent.keyboard("{Enter}");
}

/**
 * A backend with the Tank Pengadaan, answering as `/api/procurements` and `/api/bank/workspaces`
 * do. It takes each save as it comes, but holds its answer until `answer`, as a slow connection.
 */
function slowWorkspaceServer() {
  const at = "2026-12-06T01:00:00+00:00";
  const actor = { account_id: "acc-dewi", name: "Dewi Evaluator" };
  let draft: { revision: number; tree: unknown } | undefined;
  let waiting: (() => void)[] | undefined = [];
  const saves: (number | null)[] = [];
  const workspace = () => ({
    procurement_id: TANK,
    oe_status: draft ? "draft" : "none",
    draft: draft && {
      ...draft,
      status: "DRAFT",
      document_id: null,
      prices: null,
      created_at: at,
      created_by: actor,
      updated_at: at,
      updated_by: actor,
      finished_at: null,
      finished_by: null,
    },
  });
  const refuse = (status: number, code: string) =>
    Response.json({ error: { code, message: "refused", issues: [] } }, { status });
  async function request(url: string, init: RequestInit) {
    if (url === "/api/procurements")
      return Response.json({
        items: [
          {
            id: TANK,
            name: "Pengecatan Tangki Penyimpanan",
            number: "PRC-2026-002",
            function_name: "HSSE Kalimantan",
            category: "Jasa",
            created_at: at,
            vendors: [],
            oe_status: workspace().oe_status,
          },
        ],
      });
    if (url === "/api/activities") return Response.json({ items: [] });
    if (url !== `/api/bank/workspaces/${TANK}`) return refuse(404, "NOT_FOUND");
    if (init.method !== "PUT") return Response.json(workspace());
    const body = JSON.parse(String(init.body)) as {
      expected_revision: number | null;
      tree: unknown;
    };
    saves.push(body.expected_revision);
    const stale = body.expected_revision !== (draft?.revision ?? null);
    if (!stale) draft = { revision: (draft?.revision ?? 0) + 1, tree: body.tree };
    if (waiting) await new Promise<void>((go) => waiting?.push(go));
    return stale ? refuse(409, "STALE_REVISION") : Response.json(workspace());
  }
  return {
    request,
    /** The `expected_revision` of every save sent. */
    saves,
    /** Answers the saves held and every later one right away. */
    answer() {
      waiting?.forEach((go) => go());
      waiting = undefined;
    },
  };
}

describe("Pilih Pengadaan", () => {
  it("shows every Pengadaan with its OE status, finds by name or number, and locks an uploaded OE", async () => {
    renderBank("/bank/workspace");
    const list = screen.getByRole("list", { name: "Pengadaan" });
    const card = (name: string) => within(list).getByText(name).closest("li")!;
    expect(within(card("Pengecatan Tangki Penyimpanan")).getByText("Belum ada")).toBeVisible();
    expect(within(card("Pengecatan Tangki Penyimpanan")).getByText("PRC-2026-002")).toBeVisible();
    const uploaded = card("Perbaikan Dermaga dan Pengecatan");
    expect(within(uploaded).getByText("Diunggah")).toBeVisible();
    expect(within(uploaded).getByRole("button", { name: /OE diunggah/ })).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Cari Pengadaan" }), "prc-2026-014");
    expect(
      within(list)
        .getAllByRole("heading")
        .map((h) => h.textContent),
    ).toEqual(["Pemeliharaan Tangki Timbun"]);
  });

  it("makes a Pengadaan with the same Tambah pengadaan dialog and opens its OE Workspace", async () => {
    const { path } = renderBank("/bank/workspace");
    await userEvent.click(screen.getByRole("button", { name: "Tambah pengadaan" }));
    const dialog = screen.getByRole("dialog", { name: "Tambah pengadaan" });
    await userEvent.type(within(dialog).getByLabelText("Nama pengadaan"), "Perbaikan Atap Gudang");
    await userEvent.click(within(dialog).getByRole("combobox", { name: "Fungsi" }));
    await userEvent.click(await screen.findByRole("option", { name: "HSSE Kalimantan" }));
    await userEvent.click(within(dialog).getByLabelText("Jasa"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Buat pengadaan" }));
    await screen.findByRole("heading", { name: "OE Workspace" });
    expect(path()).toMatch(/^\/bank\/workspace\/proc-/);
    expect(screen.getByRole("combobox", { name: "Pengadaan" })).toHaveTextContent(
      "Perbaikan Atap Gudang",
    );
    expect(screen.getByText("Belum ada")).toBeVisible();
  }, 15_000);
});

describe("OE Workspace", () => {
  it("refuses a Pengadaan whose OE is uploaded", () => {
    renderBank("/bank/workspace/proc-dermaga");
    expect(screen.getByRole("heading", { name: "OE Pengadaan ini sudah diunggah" })).toBeVisible();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("stays closed for a Draft whose Pengadaan got an uploaded OE elsewhere", async () => {
    const runtime = createLocalRuntime(true, true);
    const app = createApplication(runtime);
    const tree = [{ id: "g1", kind: "group" as const, description: "PERSIAPAN", children: [] }];
    await app.historicalPrices.commands.saveWorkspaceDraft(TANK, tree);
    const bytes = await runtime.historicalPrices.workbook.write({
      procurement: { name: "Pengecatan", number: "PRC-2026-002", functionName: "HSSE" },
      status: "draft",
      lines: [{ kind: "group", number: "I", depth: 0, description: "PERSIAPAN" }],
    });
    const read = await app.documents.commands.prepareOwnerEstimate(
      { name: "OE.xlsx", size: bytes.byteLength, arrayBuffer: async () => bytes.buffer },
      () => {},
    );
    // Uploaded where this Draft is not known, such as on another device: the server keeps it.
    await runtime.ownerEstimate.publish({
      pendingId: read.id,
      sheetId: read.sheets[0].id,
      procurementId: TANK,
    });
    renderBank(`/bank/workspace/${TANK}`, runtime);
    expect(screen.getByRole("heading", { name: "OE Pengadaan ini sudah diunggah" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Selesaikan OE" })).toBeNull();
  });

  it("shows a Draft saved elsewhere while nothing is unsaved here, and keeps unsaved changes", async () => {
    const runtime = createLocalRuntime(true, true);
    const app = createApplication(runtime);
    const group = (id: string, description: string) => ({
      id,
      kind: "group" as const,
      description,
      children: [],
    });
    await app.historicalPrices.commands.saveWorkspaceDraft(TANK, [group("g1", "PERSIAPAN")]);
    renderBank(`/bank/workspace/${TANK}`, runtime);
    expect(rows()).toEqual(["I PERSIAPAN"]);
    // Saved by another Akun, as the reload after a server command brings it in.
    await app.historicalPrices.commands.saveWorkspaceDraft(TANK, [
      group("g1", "PERSIAPAN"),
      group("g2", "PEKERJAAN SIPIL"),
    ]);
    await waitFor(() => expect(rows()).toEqual(["I PERSIAPAN", "II PEKERJAAN SIPIL"]));
    await userEvent.click(screen.getByRole("button", { name: "Tambah kelompok" }));
    await addRow("PEKERJAAN AKHIR");
    await app.historicalPrices.commands.saveWorkspaceDraft(TANK, [group("g1", "PERSIAPAN")]);
    await waitFor(() =>
      expect(rows()).toEqual(["I PERSIAPAN", "II PEKERJAAN SIPIL", "III PEKERJAAN AKHIR"]),
    );
  });

  it("stays Belum ada when left without work, and becomes Draft with the first Kelompok", async () => {
    const { router, drafts, path } = renderBank(`/bank/workspace/${TANK}`);
    expect(screen.getByRole("link", { name: "Kembali ke Bank Data OE" })).toHaveAttribute(
      "href",
      "/bank",
    );
    expect(screen.getByRole("columnheader", { name: "Uraian pekerjaan" })).toBeVisible();
    await userEvent.click(screen.getByRole("link", { name: "Kembali ke Bank Data OE" }));
    expect(path()).toBe("/bank");
    expect(screen.getByRole("link", { name: /OE Workspace/ })).toHaveTextContent(
      "0 Draft · 0 Selesai",
    );
    expect(drafts()).toEqual([]);

    await router.navigate(`/bank/workspace/${TANK}`);
    await userEvent.click(await screen.findByRole("button", { name: "Tambah kelompok" }));
    // The top holds only a Kelompok.
    expect(screen.getByRole("radio", { name: "Item pekerjaan" })).toBeDisabled();
    await addRow("PEKERJAAN PERSIAPAN");
    expect(rows()).toEqual(["I PEKERJAAN PERSIAPAN"]);
    expect(screen.getByText("Draft")).toBeVisible();
    expect(drafts()).toHaveLength(1);
    await userEvent.click(screen.getByRole("link", { name: "Kembali ke Bank Data OE" }));
    expect(screen.getByRole("link", { name: /OE Workspace/ })).toHaveTextContent(
      "1 Draft · 0 Selesai",
    );
  });

  it("starts the Draft on the server once when the next row comes before it is answered", async () => {
    const server = slowWorkspaceServer();
    const { runtime, reload } = createServerRuntime({
      client: createHttpClient({ request: server.request }),
      modules: [procurementServerModule, oeWorkspaceServerModule],
    });
    await reload();
    const { drafts } = renderBank(`/bank/workspace/${TANK}`, runtime);
    await userEvent.click(await screen.findByRole("button", { name: "Tambah kelompok" }));
    await addRow("PERSIAPAN");
    await userEvent.click(screen.getByRole("button", { name: "Item pekerjaan di awal I" }));
    await addRow("Mobilisasi", "1", "Ls");
    server.answer();
    await waitFor(() => expect(drafts()).toHaveLength(1));
    expect(server.saves).toEqual([null]);
    expect(screen.queryByRole("alert")).toBeNull();
    // The later row stays an unsaved change until Simpan draft.
    expect(rows()).toEqual(["I PERSIAPAN", "1.1 Mobilisasi"]);
    expect(drafts()[0].tree[0].children).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Simpan draft" }));
    await waitFor(() => expect(drafts()[0].tree[0].children).toHaveLength(1));
    expect(server.saves).toEqual([null, 1]);
  });

  it("types rows straight into the table, numbers them by position and keeps them as a Draft", async () => {
    const { router, drafts, path } = renderBank(`/bank/workspace/${TANK}`);
    await userEvent.click(screen.getByRole("button", { name: "Tambah kelompok" }));
    await addRow("PERSIAPAN");
    await userEvent.click(screen.getByRole("button", { name: "Item pekerjaan di awal I" }));
    await addRow("Pengecatan tangki", "2,5", "m²");
    await userEvent.click(screen.getByRole("button", { name: "Item pekerjaan di awal I" }));
    await addRow("Mobilisasi", "1", "Ls");
    expect(rows()).toEqual(["I PERSIAPAN", "1.1 Mobilisasi", "1.2 Pengecatan tangki"]);
    expect(within(table()).getByText("2,5")).toBeVisible();

    // Escape drops the row; an Item needs its satuan.
    await userEvent.click(screen.getByRole("button", { name: "Subkelompok setelah 1.2" }));
    await userEvent.keyboard("Batal{Escape}");
    expect(rows()).toHaveLength(3);
    await userEvent.click(screen.getByRole("button", { name: "Item pekerjaan setelah 1.1" }));
    await addRow("Pembersihan", "1");
    expect(screen.getByRole("alert")).toHaveTextContent("Satuan wajib diisi.");
    await userEvent.type(screen.getByRole("combobox", { name: "Satuan" }), "Ls{Enter}");
    expect(rows()).toEqual([
      "I PERSIAPAN",
      "1.1 Mobilisasi",
      "1.2 Pembersihan",
      "1.3 Pengecatan tangki",
    ]);

    // Induk and Posisi move the new row before it is added.
    await userEvent.click(screen.getByRole("button", { name: "Tambah kelompok" }));
    await addRow("PEMELIHARAAN");
    await userEvent.click(screen.getByRole("button", { name: "Subkelompok di awal II" }));
    await userEvent.click(screen.getByRole("combobox", { name: "Induk" }));
    await userEvent.click(await screen.findByRole("option", { name: "I · PERSIAPAN" }));
    await userEvent.click(screen.getByRole("combobox", { name: "Posisi" }));
    await userEvent.click(await screen.findByRole("option", { name: "Setelah 1.1 · Mobilisasi" }));
    await addRow("Perancah");
    expect(rows()).toEqual([
      "I PERSIAPAN",
      "1.1 Mobilisasi",
      "1.2 Perancah",
      "1.3 Pembersihan",
      "1.4 Pengecatan tangki",
      "II PEMELIHARAAN",
    ]);

    // Edit and delete; numbers shift.
    await userEvent.click(screen.getByRole("button", { name: "Ubah 1.4" }));
    const uraian = screen.getByRole("textbox", { name: "Uraian pekerjaan" });
    await userEvent.clear(uraian);
    await userEvent.type(uraian, "Pengecatan ulang tangki{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Hapus 1.3" }));
    expect(rows()).toEqual([
      "I PERSIAPAN",
      "1.1 Mobilisasi",
      "1.2 Perancah",
      "1.3 Pengecatan ulang tangki",
      "II PEMELIHARAAN",
    ]);

    // Search keeps the Kelompok above a match; Tutup semua folds every Kelompok.
    await userEvent.type(screen.getByRole("textbox", { name: "Cari nomor atau uraian" }), "ulang");
    expect(rows()).toEqual(["I PERSIAPAN", "1.3 Pengecatan ulang tangki"]);
    await userEvent.clear(screen.getByRole("textbox", { name: "Cari nomor atau uraian" }));
    await userEvent.click(screen.getByRole("button", { name: "Tutup semua" }));
    expect(rows()).toEqual(["I PERSIAPAN", "II PEMELIHARAAN"]);
    await userEvent.click(screen.getByRole("button", { name: "Buka semua" }));
    expect(rows()).toHaveLength(5);

    await userEvent.click(screen.getByRole("button", { name: "Simpan draft" }));
    await waitFor(() => expect(drafts()[0].tree[0].children).toHaveLength(3));
    expect(screen.getByRole("button", { name: "Simpan draft" })).toBeDisabled();

    // The saved Draft opens again when the Pengadaan is chosen.
    await router.navigate("/bank/workspace");
    await userEvent.click(
      await screen.findByRole("link", { name: "Lanjutkan Pengecatan Tangki Penyimpanan" }),
    );
    expect(path()).toBe(`/bank/workspace/${TANK}`);
    expect(rows()).toHaveLength(5);
  }, 30_000);

  it("keeps the new row in sight when its Induk is closed or a search hides it", async () => {
    renderBank(`/bank/workspace/${TANK}`);
    await userEvent.click(screen.getByRole("button", { name: "Tambah kelompok" }));
    await addRow("PERSIAPAN");
    await userEvent.click(screen.getByRole("button", { name: "Item pekerjaan di awal I" }));
    await addRow("Mobilisasi", "1", "Ls");
    await userEvent.click(screen.getByRole("button", { name: "Tutup semua" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Cari nomor atau uraian" }), "zzz");
    await userEvent.click(screen.getByRole("button", { name: "Tambah kelompok" }));
    expect(screen.getByRole("textbox", { name: "Nama kelompok" })).toBeVisible();
    await userEvent.click(screen.getByRole("combobox", { name: "Induk" }));
    await userEvent.click(await screen.findByRole("option", { name: "I · PERSIAPAN" }));
    await userEvent.click(screen.getByRole("radio", { name: "Item pekerjaan" }));
    await addRow("Pembersihan", "1", "Ls");
    expect(rows()).toEqual(["I PERSIAPAN", "1.1 Mobilisasi", "1.2 Pembersihan"]);
    await userEvent.click(screen.getByRole("button", { name: "Ubah 1.1" }));
    expect(screen.getByRole("textbox", { name: "Kuantitas" })).toHaveValue("1");
  }, 30_000);

  it("asks before leaving unsaved changes and deletes a Kelompok with its rows after confirming", async () => {
    const { drafts, path } = renderBank(`/bank/workspace/${TANK}`);
    await userEvent.click(screen.getByRole("button", { name: "Tambah kelompok" }));
    await addRow("PERSIAPAN");
    await userEvent.click(screen.getByRole("button", { name: "Item pekerjaan di awal I" }));
    await addRow("Mobilisasi", "1", "Ls");
    await userEvent.click(screen.getByRole("button", { name: "Hapus I" }));
    const confirm = screen.getByRole("dialog", { name: "Hapus kelompok?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Hapus kelompok" }));
    expect(rows()).toEqual([]);
    await userEvent.click(screen.getByRole("link", { name: "Kembali ke Bank Data OE" }));
    const leave = screen.getByRole("dialog", { name: "Perubahan belum disimpan" });
    await userEvent.click(within(leave).getByRole("button", { name: "Tetap di sini" }));
    expect(path()).toBe(`/bank/workspace/${TANK}`);
    // The Draft kept the first Kelompok it started with.
    expect(drafts()[0].tree.map((n) => n.description)).toEqual(["PERSIAPAN"]);
  });

  it("prices Items from Bantuan Estimasi, lets the Evaluator type a harga and go back to it", async () => {
    const { drafts } = renderBank(`/bank/workspace/${TANK}`);
    await userEvent.click(screen.getByRole("button", { name: "Tambah kelompok" }));
    await addRow("PEMELIHARAAN");
    await userEvent.click(screen.getByRole("button", { name: "Item pekerjaan di awal I" }));
    await addRow("Pengecatan tangki", "10", "m²");
    await userEvent.click(screen.getByRole("button", { name: "Item pekerjaan setelah 1.1" }));
    await addRow("Pembersihan area", "1", "Ls");
    const cells = (number: string) => {
      const row = within(table())
        .getAllByRole("row")
        .find((r) => r.querySelector(".oew-num")?.textContent === number)!;
      return within(row)
        .getAllByRole("cell")
        .slice(3)
        .map((cell) => cell.textContent);
    };
    await waitFor(() => expect(cells("1.1")).toEqual(["Rp630.000", "Rp314.000", "Rp944.000"]));
    expect(cells("1.2")).toEqual(["–", "–", "Belum dihitung"]);
    expect(cells("I")).toEqual(["Rp630.000", "Rp314.000", "Rp944.000"]);
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent("1 dari 2 item dihitung");
    expect(footer).toHaveTextContent("Total OE sementara Rp944.000");
    expect(screen.getByRole("region", { name: "Rincian estimasi" })).toHaveTextContent(
      "Total OE sementara Rp944.000",
    );

    // An opened row shows its harga satuan and the Acuan harga it comes from.
    await userEvent.click(screen.getByRole("button", { name: "Buka harga 1.1" }));
    const acuan = screen.getByRole("region", { name: "Acuan harga 1.1" });
    expect(
      within(acuan)
        .getAllByRole("row")
        .slice(1)
        .map((r) =>
          within(r)
            .getAllByRole("cell")
            .map((c) => c.textContent),
        ),
    ).toEqual([
      [
        "OE-Historis-2024.xlsxPengecatan TangkiPengecatan tangki timbun",
        "2024",
        "850 m²",
        "Rp55.000",
        "Rp30.000",
        "Rp85.000",
      ],
      [
        "OE-Historis-2025.xlsxPengecatanPengecatan tangki",
        "2025",
        "640 m²",
        "Rp60.000",
        "Rp30.000",
        "Rp90.000",
      ],
      [
        "OE-Historis-2026.xlsxPengecatan TangkiPengecatan ulang tangki timbun",
        "2026",
        "900 m²",
        "Rp65.000",
        "Rp30.000",
        "Rp95.000",
      ],
      [
        "OE-Historis-2023-Fasilitas-Avtur.xlsxPengecatanPengecatan tangki timbun avtur",
        "2023",
        "860 m²",
        "Rp61.200",
        "Rp32.800",
        "Rp94.000",
      ],
      [
        "OE-Historis-2025-Revitalisasi-Tangki.xlsxPelapisan dan PengecatanPengecatan tangki sistem epoksi tiga lapis",
        "2025",
        "1.150 m²",
        "Rp64.800",
        "Rp32.900",
        "Rp97.700",
      ],
      [
        "OE-Historis-2025-Bangunan-DPPU.xlsxPengecatan dan PerlengkapanPengecatan tangki avtur bagian luar",
        "2025",
        // 280 m² in the fixture, every volume of that OE times 0,8.
        "224 m²",
        "Rp66.100",
        "Rp37.900",
        "Rp104.000",
      ],
    ]);
    expect(within(acuan).getByRole("columnheader", { name: "Volume" })).toBeVisible();
    const prices = screen.getByRole("region", { name: "Harga satuan 1.1" });
    const material = within(prices).getByRole("textbox", { name: "Material / m²" });
    expect(material).toHaveValue("63.000");
    expect(within(prices).getByRole("textbox", { name: "Jasa / m²" })).toHaveValue("31.400");

    // A typed harga is marked Diketik and kept with the Draft.
    await userEvent.clear(material);
    await userEvent.type(material, "70.000");
    expect(within(prices).getByText("Diketik")).toBeVisible();
    expect(cells("1.1")).toEqual(["Rp700.000", "Rp314.000", "DiketikRp1.014.000"]);
    expect(footer).toHaveTextContent("Total OE sementara Rp1.014.000");
    await userEvent.click(screen.getByRole("button", { name: "Simpan draft" }));
    await waitFor(() =>
      expect(drafts()[0].tree[0].children[0].typed).toEqual({
        material: "70000",
        service: "31400",
      }),
    );
    await userEvent.type(material, "x");
    expect(within(prices).getByRole("alert")).toHaveTextContent("Isi dengan angka");
    expect(cells("1.1")[2]).toBe("DiketikRp1.014.000");

    // Pakai acuan goes back to the Bantuan Estimasi.
    await userEvent.click(within(prices).getByRole("button", { name: "Pakai acuan" }));
    expect(within(prices).queryByText("Diketik")).toBeNull();
    expect(material).toHaveValue("63.000");
    expect(cells("1.1")).toEqual(["Rp630.000", "Rp314.000", "Rp944.000"]);

    // An Item without acuan is counted once its harga is typed.
    await userEvent.click(screen.getByRole("button", { name: "Buka harga 1.2" }));
    expect(
      within(screen.getByRole("region", { name: "Acuan harga 1.2" })).getByText(
        "Tidak ada acuan harga",
      ),
    ).toBeVisible();
    const clean = screen.getByRole("region", { name: "Harga satuan 1.2" });
    await userEvent.type(within(clean).getByRole("textbox", { name: "Jasa / Ls" }), "250000");
    expect(within(clean).queryByRole("button", { name: "Pakai acuan" })).toBeNull();
    expect(cells("1.2")).toEqual(["Rp0", "Rp250.000", "DiketikRp250.000"]);
    expect(footer).toHaveTextContent("2 dari 2 item dihitung");
    expect(footer).toHaveTextContent("Total OE sementara Rp1.194.000");

    // A harga with decimals stays as typed in its field, and shows in whole Rupiah elsewhere.
    const service = within(clean).getByRole("textbox", { name: "Jasa / Ls" });
    await userEvent.clear(service);
    await userEvent.type(service, "250.000,5");
    expect(service).toHaveValue("250.000,5");
    expect(within(clean).getByText("Total / Ls").nextElementSibling).toHaveTextContent("Rp250.001");
    expect(cells("1.2")).toEqual(["Rp0", "Rp250.001", "DiketikRp250.001"]);
    expect(footer).toHaveTextContent("Total OE sementara Rp1.194.001");
  }, 30_000);

  it("lists each Satuan Standar once, prices a typed satuan by it and keeps the satuan as typed", async () => {
    const { drafts } = renderBank(`/bank/workspace/${TANK}`);
    await userEvent.click(screen.getByRole("button", { name: "Tambah kelompok" }));
    await addRow("PEMELIHARAAN");
    await userEvent.click(screen.getByRole("button", { name: "Item pekerjaan di awal I" }));
    await addRow("Pengecatan tangki", "10", "M2");
    const cells = () =>
      within(within(table()).getAllByRole("row")[2])
        .getAllByRole("cell")
        .slice(2)
        .map((cell) => cell.textContent);
    // The same Acuan harga as for m²: Material 63.000 and Jasa 31.400 per satuan.
    await waitFor(() => expect(cells()).toEqual(["M2", "Rp630.000", "Rp314.000", "Rp944.000"]));
    await userEvent.click(screen.getByRole("button", { name: "Buka harga 1.1" }));
    expect(
      within(screen.getByRole("region", { name: "Acuan harga 1.1" })).getAllByRole("row"),
    ).toHaveLength(7);
    await userEvent.click(screen.getByRole("button", { name: "Simpan draft" }));
    await waitFor(() => expect(drafts()[0].tree[0].children[0].unit).toBe("M2"));

    // The satuan list holds each Satuan Standar once.
    const units = [...document.querySelectorAll("datalist option")].map(
      (option) => (option as HTMLOptionElement).value,
    );
    expect(units).toEqual([...new Set(units)]);
    expect(units).toEqual(expect.arrayContaining(["ls", "m²", "l"]));
    expect(units).not.toContain("Ls");
    expect(units).not.toContain("ltr");
  }, 30_000);

  it("deletes the Draft after confirming, back to Belum ada", async () => {
    const { drafts, path } = renderBank(`/bank/workspace/${TANK}`);
    await userEvent.click(screen.getByRole("button", { name: "Tambah kelompok" }));
    await addRow("PERSIAPAN");
    await userEvent.click(screen.getByRole("button", { name: "Hapus draft" }));
    const confirm = screen.getByRole("dialog", { name: "Hapus draft OE?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Hapus draft" }));
    await waitFor(() => expect(path()).toBe("/bank/workspace"));
    expect(drafts()).toEqual([]);
    const card = (await screen.findByText("Pengecatan Tangki Penyimpanan")).closest("li")!;
    expect(within(card).getByText("Belum ada")).toBeVisible();
  });

  it("exports the OE as shown to Excel, named after the Pengadaan number", async () => {
    const { downloads } = renderBank(`/bank/workspace/${TANK}`);
    const exportButton = screen.getByRole("button", { name: "Ekspor Excel" });
    expect(exportButton).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Tambah kelompok" }));
    await addRow("PERSIAPAN");
    await userEvent.click(screen.getByRole("button", { name: "Item pekerjaan di awal I" }));
    await addRow("Mobilisasi", "1", "Ls");
    await userEvent.click(exportButton);
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0].fileName).toBe("OE-PRC-2026-002.xlsx");
    const [sheet] = await parseOwnerEstimate(downloads[0].bytes.buffer);
    expect(
      sheet.rows
        .filter((row) => row.kind === "CATEGORY" || row.kind === "ITEM")
        .map((row) => `${row.number} ${row.description}`),
    ).toEqual(["I PERSIAPAN", "1.1 Mobilisasi"]);
    // The harga satuan comes from the table, Bantuan Estimasi included, not only typed harga.
    const item = sheet.rows.find((row) => row.kind === "ITEM")!;
    expect(item.unitPrice).toBeDefined();
  });

  it("finishes the OE once every Item has a harga: it becomes the OE Pengadaan and only reads", async () => {
    const { drafts, documents } = renderBank(`/bank/workspace/${TANK}`);
    const finish = screen.getByRole("button", { name: "Selesaikan OE" });
    expect(finish).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Tambah kelompok" }));
    await addRow("PEMELIHARAAN");
    await userEvent.click(screen.getByRole("button", { name: "Item pekerjaan di awal I" }));
    await addRow("Pengecatan tangki", "10", "m²");
    await userEvent.click(screen.getByRole("button", { name: "Item pekerjaan setelah 1.1" }));
    await addRow("Pembersihan area", "1", "Ls");
    const footer = screen.getByRole("contentinfo");
    await waitFor(() => expect(footer).toHaveTextContent("1 dari 2 item dihitung"));
    expect(finish).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Buka harga 1.2" }));
    const clean = screen.getByRole("region", { name: "Harga satuan 1.2" });
    await userEvent.type(within(clean).getByRole("textbox", { name: "Jasa / Ls" }), "250000");
    expect(finish).toBeEnabled();
    await userEvent.click(finish);
    const confirm = screen.getByRole("dialog", { name: "Selesaikan OE?" });
    expect(confirm).toHaveTextContent(
      "OE yang selesai menjadi OE Pengadaan dan tidak dapat diubah lagi.",
    );
    await userEvent.click(within(confirm).getByRole("button", { name: "Selesaikan OE" }));

    await waitFor(() => expect(drafts()[0]?.status).toBe("done"));
    const oe = documents().find((d) => d.procurementId === TANK && d.kind === "OE")!;
    expect(oe).toMatchObject({ name: "OE-PRC-2026-002.xlsx", status: "CONFIRMED" });
    expect(await screen.findByText("Selesai")).toBeVisible();
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Total OE Rp1.194.000");
    expect(screen.queryByRole("button", { name: "Selesaikan OE" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Simpan draft" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Hapus draft" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tambah kelompok" })).toBeNull();
    expect(screen.getByRole("button", { name: "Ekspor Excel" })).toBeEnabled();
  }, 30_000);
});

describe("Acuan Mirip in OE Workspace", () => {
  /** Material, Jasa and Total of a row, as the table reads. */
  const cells = (number: string) => {
    const row = within(table())
      .getAllByRole("row")
      .find((r) => r.querySelector(".oew-num")?.textContent === number)!;
    return within(row)
      .getAllByRole("cell")
      .slice(3)
      .map((cell) => cell.textContent);
  };
  const uraianOf = (references: HTMLElement) =>
    within(references)
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell")[0].textContent);
  /** A Kelompok with one Item, its row opened. */
  const addValve = async (description = "katup gerbang 6 inci", unit = "bh") => {
    await userEvent.click(screen.getByRole("button", { name: "Tambah kelompok" }));
    await addRow("PERALATAN");
    await userEvent.click(screen.getByRole("button", { name: "Item pekerjaan di awal I" }));
    await addRow(description, "2", unit);
    await userEvent.click(screen.getByRole("button", { name: "Buka harga 1.1" }));
  };

  it("keeps an Item whose words find nothing Belum dihitung until Pakai acuan mirip", async () => {
    renderBank(`/bank/workspace/${TANK}`);
    await addValve();
    const acuan = screen.getByRole("region", { name: "Acuan harga 1.1" });
    const similar = await within(acuan).findByRole("table", { name: "4 acuan mirip" });
    // Two uraian of 2 references each; the 8 inci and the Tee are left out.
    expect(uraianOf(similar)).toEqual([
      expect.stringContaining("Gate valve 150# diameter 6 inci"),
      expect.stringContaining("Gate valve 150# diameter 6 inci"),
      expect.stringContaining("Gate valve ANSI 150 flanged dia. 6 inci"),
      expect.stringContaining("Gate valve ANSI 150 flanged dia. 6 inci"),
    ]);
    expect(within(acuan).queryByText("Tidak ada acuan harga")).toBeNull();
    expect(cells("1.1")).toEqual(["–", "–", "Belum dihitung"]);
    expect(screen.getByRole("contentinfo")).toHaveTextContent("0 dari 1 item dihitung");

    await userEvent.click(within(acuan).getByRole("button", { name: "Pakai acuan mirip" }));
    // The button is gone, so the keyboard goes on from the Acuan harga of the Item.
    expect(within(acuan).getByRole("heading", { name: "Acuan harga" })).toHaveFocus();
    // Material (13.467.600 + 15.210.000) / 2, Jasa (796.900 + 821.800) / 2, times 2.
    await waitFor(() =>
      expect(cells("1.1")).toEqual(["Rp28.677.600", "Rp1.618.700", "Rp30.296.300"]),
    );
    expect(within(acuan).getByRole("heading", { name: "Acuan harga" })).toHaveFocus();
    const prices = screen.getByRole("region", { name: "Harga satuan 1.1" });
    expect(within(prices).getByRole("textbox", { name: "Material / bh" })).toHaveValue(
      "14.338.800",
    );
    const used = within(acuan).getByRole("table");
    expect(uraianOf(used)).toEqual(Array(4).fill(expect.stringContaining("6 inci mirip")));
    expect(within(acuan).queryByRole("table", { name: /acuan mirip/ })).toBeNull();
    expect(within(acuan).queryByRole("button", { name: "Pakai acuan mirip" })).toBeNull();
    expect(acuan.textContent).not.toMatch(/\bAI\b|prediksi|skor|%/i);
  });

  it("finds no Acuan Mirip for other words, nor once the words find 3 references", async () => {
    renderBank(`/bank/workspace/${TANK}`);
    await userEvent.click(screen.getByRole("button", { name: "Tambah kelompok" }));
    await addRow("PERALATAN");
    await userEvent.click(screen.getByRole("button", { name: "Item pekerjaan di awal I" }));
    await addRow("genset", "1", "unit");
    await userEvent.click(screen.getByRole("button", { name: "Item pekerjaan setelah 1.1" }));
    await addRow("pengecatan tangki", "10", "m²");
    await waitFor(() => expect(cells("1.2")[2]).toBe("Rp944.000"));
    await userEvent.click(screen.getByRole("button", { name: "Buka harga 1.1" }));
    await userEvent.click(screen.getByRole("button", { name: "Buka harga 1.2" }));
    expect(
      within(screen.getByRole("region", { name: "Acuan harga 1.1" })).getByText(
        "Tidak ada acuan harga",
      ),
    ).toBeVisible();
    expect(cells("1.1")).toEqual(["–", "–", "Belum dihitung"]);
    expect(screen.queryByText(/acuan mirip/i)).toBeNull();
  });

  it("keeps Pakai acuan mirip with the Draft, through a new kuantitas, until the uraian changes", async () => {
    const runtime = createLocalRuntime(true, true);
    const { drafts } = renderBank(`/bank/workspace/${TANK}`, runtime);
    await addValve();
    const acuan = screen.getByRole("region", { name: "Acuan harga 1.1" });
    await userEvent.click(await within(acuan).findByRole("button", { name: "Pakai acuan mirip" }));
    await userEvent.click(screen.getByRole("button", { name: "Simpan draft" }));
    await waitFor(() => expect(drafts()[0].tree[0].children[0].useSimilar).toBe(true));

    // Opened again: priced with the Acuan Mirip without asking.
    cleanup();
    renderBank(`/bank/workspace/${TANK}`, runtime);
    await waitFor(() =>
      expect(cells("1.1")).toEqual(["Rp28.677.600", "Rp1.618.700", "Rp30.296.300"]),
    );
    await userEvent.click(screen.getByRole("button", { name: "Buka harga 1.1" }));
    expect(
      uraianOf(within(screen.getByRole("region", { name: "Acuan harga 1.1" })).getByRole("table")),
    ).toEqual(Array(4).fill(expect.stringContaining("mirip")));

    // A new kuantitas keeps it.
    await userEvent.click(screen.getByRole("button", { name: "Ubah 1.1" }));
    const quantity = screen.getByRole("textbox", { name: "Kuantitas" });
    await userEvent.clear(quantity);
    await userEvent.type(quantity, "3{Enter}");
    await waitFor(() => expect(cells("1.1")[2]).toBe("Rp45.444.450"));

    // A new uraian, even in capital letters only, undoes it: Belum dihitung until used again.
    await userEvent.click(screen.getByRole("button", { name: "Ubah 1.1" }));
    const uraian = screen.getByRole("textbox", { name: "Uraian pekerjaan" });
    await userEvent.clear(uraian);
    await userEvent.type(uraian, "Katup gerbang 6 inci{Enter}");
    await waitFor(() => expect(cells("1.1")).toEqual(["–", "–", "Belum dihitung"]));
    expect(
      within(screen.getByRole("region", { name: "Acuan harga 1.1" })).getByRole("table", {
        name: "4 acuan mirip",
      }),
    ).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Simpan draft" }));
    await waitFor(() => expect(drafts()[0].tree[0].children[0]).not.toHaveProperty("useSimilar"));
  }, 30_000);

  it("keeps a typed harga over the Acuan Mirip, and Pakai acuan goes back to them", async () => {
    renderBank(`/bank/workspace/${TANK}`);
    await addValve();
    const prices = screen.getByRole("region", { name: "Harga satuan 1.1" });
    await userEvent.type(within(prices).getByRole("textbox", { name: "Jasa / bh" }), "100000");
    expect(cells("1.1")).toEqual(["Rp0", "Rp200.000", "DiketikRp200.000"]);
    const acuan = screen.getByRole("region", { name: "Acuan harga 1.1" });
    await userEvent.click(await within(acuan).findByRole("button", { name: "Pakai acuan mirip" }));
    await waitFor(() => expect(within(acuan).getAllByText("mirip")).toHaveLength(4));
    expect(cells("1.1")).toEqual(["Rp0", "Rp200.000", "DiketikRp200.000"]);

    await userEvent.click(within(prices).getByRole("button", { name: "Pakai acuan" }));
    expect(cells("1.1")).toEqual(["Rp28.677.600", "Rp1.618.700", "Rp30.296.300"]);
  });

  /**
   * OE Workspace with a server that answers as the mock runtime does, then adds two Acuan Mirip
   * before Pakai acuan mirip, or none because its search by meaning failed.
   */
  const renderWithSimilar = (unavailable: boolean) => {
    const runtime = createLocalRuntime(true, true);
    const real = runtime.historicalPrices.gateway.unitPriceAids;
    const near = runtime.historicalPrices.queries
      .getSnapshot()
      .historicalItems.filter((item) => item.description === "Direksi keet dan gudang sementara")
      .slice(0, 2);
    const unitPriceAids: typeof real = async (requests) =>
      (await real(requests)).map((aid, i) =>
        unavailable
          ? { ...aid, similarUnavailable: true }
          : requests[i].useSimilar
            ? aid
            : { ...aid, similarCandidates: near },
      );
    renderBank(`/bank/workspace/${TANK}`, {
      ...runtime,
      historicalPrices: {
        ...runtime.historicalPrices,
        gateway: { ...runtime.historicalPrices.gateway, unitPriceAids },
      },
    });
  };

  it("adds +N acuan mirip under the Acuan harga of 1 or 2 references", async () => {
    renderWithSimilar(false);
    await addValve("kalibrasi instrumen level", "ls");
    const acuan = screen.getByRole("region", { name: "Acuan harga 1.1" });
    const similar = await within(acuan).findByRole("table", { name: "+2 acuan mirip" });
    expect(uraianOf(similar)).toEqual([
      expect.stringContaining("Direksi keet dan gudang sementara"),
      expect.stringContaining("Direksi keet dan gudang sementara"),
    ]);
    expect(within(acuan).getByText("Acuan harga")).toBeVisible();
    expect(uraianOf(within(acuan).getAllByRole("table")[0])).toHaveLength(1);
    // Priced from the words' reference meanwhile: 2 × Rp7.014.100.
    expect(cells("1.1")[2]).toBe("Rp14.028.200");
    expect(within(acuan).getByRole("button", { name: "Pakai acuan mirip" })).toBeEnabled();
  });

  it("says Acuan mirip tidak tersedia under the Acuan harga", async () => {
    renderWithSimilar(true);
    await addValve("kalibrasi instrumen level", "ls");
    const acuan = screen.getByRole("region", { name: "Acuan harga 1.1" });
    expect(await within(acuan).findByText("Acuan mirip tidak tersedia")).toBeVisible();
    expect(within(acuan).getAllByRole("table")).toHaveLength(1);
    expect(within(acuan).queryByRole("button", { name: "Pakai acuan mirip" })).toBeNull();
  });
});
