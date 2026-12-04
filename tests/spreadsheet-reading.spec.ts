import { expect, test } from "@playwright/test";
import type { BrowserContext, Locator, Page, Route } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fakeStoredFiles } from "../src/infrastructure/http/testing/fake-stored-files";

// The HTTP runtime reads an OE and a Rincian Penawaran with the server's reader over its event
// stream: the upload card shows the reader's steps (Batal stops the reading), the reading goes on
// while the Evaluator works elsewhere, the card and a notification offer Lihat when it is done,
// the file is sent once more when the stream breaks, Coba lagi follows a failed reading, and the
// review shows the reader's "Perlu dicek" labels and sheet warnings and confirms with them. The
// PRISM API is a fake the test answers; no backend and no AI provider runs.

const OE_FILE = "OE-Perbaikan-Dermaga.xlsx";
const OFFER_FILE = "Penawaran-Karang-Bahari-Wiratama.xlsx";
const PROCUREMENT = { id: "proc-1", name: "Perbaikan Dermaga Uji", number: "PRC-2026-001" };
const VENDOR = { id: "vendor-1", name: "PT Karang Bahari Wiratama" };
const ACCOUNT = {
  id: "akun-dewi",
  name: "Dewi Evaluator",
  email: "dewi@contoh.test",
  username: null,
  role: "MEMBER",
};

// The reasons and warnings are the server reader's own words (backend checks.py).
const OE_LABEL = { code: "SERVICES_AMOUNT", reason: "Volume × harga Jasa ≠ jumlah" };
const OE_WARNING = "Berkas memuat lebih dari satu Kelompok Harga. Pastikan kelompok yang dipakai.";
const OFFER_LABEL = { code: "VOLUME_MISSING", reason: "Volume tidak terbaca" };
const OFFER_WARNING = "Berkas ini tampak seperti OE, bukan Rincian Penawaran.";

type Check = { code: string; reason: string };
const value = (cell: string, figure: string) => ({ state: "VALUE", value: figure, cell });
const blank = (cell: string) => ({ state: "BLANK", value: null, cell });

/**
 * A table row as the server's reader sends it. Columns: B Uraian, C Satuan, D Volume, E and F
 * Harga Satuan Material and Jasa, G and H Jumlah Material and Jasa.
 */
function row(
  sheet: string,
  sourceRow: number,
  kind: "CATEGORY" | "ITEM" | "TOTAL",
  number: string,
  description: string,
  figures: {
    parent?: number;
    unit?: string;
    volume?: string | null;
    price?: [material: string | null, services: string | null];
    amount?: [material: string | null, services: string | null];
    checks?: Check[];
  } = {},
) {
  const address = (column: string) => `${column}${sourceRow}`;
  const figure = (column: string, printed: string | null | undefined) =>
    printed ? value(address(column), printed) : blank(address(column));
  return {
    id: `${sheet}:r${sourceRow}`,
    sourceRow,
    ...(figures.parent ? { parentId: `${sheet}:r${figures.parent}` } : {}),
    level: figures.parent ? 1 : 0,
    number,
    description,
    descriptionCells: [address("B")],
    kind,
    scope: kind === "CATEGORY" ? "NONE" : "SPLIT",
    material: figure("G", figures.amount?.[0]),
    services: figure("H", figures.amount?.[1]),
    ...(kind === "ITEM"
      ? {
          unit: figures.unit ? value(address("C"), figures.unit) : blank(address("C")),
          volume: figure("D", figures.volume),
          unitPrice: {
            material: figure("E", figures.price?.[0]),
            services: figure("F", figures.price?.[1]),
          },
        }
      : {}),
    ...(figures.checks ? { checks: figures.checks } : {}),
  };
}

/** The OE table: 3 Item Pekerjaan, one of them labelled, and a sheet warning. */
const OE_SHEET = {
  id: "RAB",
  name: "RAB",
  rows: [
    row("RAB", 10, "CATEGORY", "I", "PEKERJAAN PERSIAPAN"),
    row("RAB", 11, "ITEM", "1", "Mobilisasi dan demobilisasi", {
      parent: 10,
      unit: "ls",
      volume: "1",
      price: ["1500000", "2000000"],
      amount: ["1500000", "2000000"],
    }),
    row("RAB", 12, "ITEM", "2", "Pembersihan lokasi kerja", {
      parent: 10,
      unit: "m2",
      volume: "200",
      price: [null, "3500"],
      amount: [null, "750000"],
      checks: [OE_LABEL],
    }),
    row("RAB", 13, "CATEGORY", "II", "PEKERJAAN PIPA"),
    row("RAB", 14, "ITEM", "1", "Penggantian pipa baja 4 inci", {
      parent: 13,
      unit: "m",
      volume: "120",
      price: ["250000", "85000"],
      amount: ["30000000", "10200000"],
    }),
    row("RAB", 15, "TOTAL", "", "TOTAL", { amount: ["31500000", "12950000"] }),
  ],
  warnings: [OE_WARNING],
};

/** The Rincian Penawaran table: 2 Item Pekerjaan, one whose Volume the reader could not read. */
const OFFER_SHEET = {
  id: "Penawaran",
  name: "Penawaran",
  rows: [
    row("Penawaran", 8, "CATEGORY", "I", "PEKERJAAN PERSIAPAN"),
    row("Penawaran", 9, "ITEM", "1", "Mobilisasi dan demobilisasi", {
      parent: 8,
      unit: "ls",
      volume: "1",
      price: ["1400000", "1900000"],
      amount: ["1400000", "1900000"],
    }),
    row("Penawaran", 10, "ITEM", "2", "Pembersihan lokasi kerja", {
      parent: 8,
      unit: "m2",
      volume: null,
      price: [null, "3400"],
      amount: [null, "680000"],
      checks: [OFFER_LABEL],
    }),
    row("Penawaran", 11, "TOTAL", "", "TOTAL", { amount: ["1400000", "2580000"] }),
  ],
  warnings: [OFFER_WARNING],
};

const refuse = (route: Route, status: number, code: string) =>
  route.fulfill({ status, json: { error: { code, message: "ditolak", issues: [] } } });

/** A message of the reader's event stream. */
const message = (event: string, data: unknown) =>
  `event: ${event}\r\ndata: ${JSON.stringify(data)}\r\n\r\n`;

/**
 * The PRISM API for one Pengadaan with one Vendor, kept in memory. The reader answers over its
 * event stream with the tables above; `readings` lists what the page sent it, `hold` keeps the
 * next reading waiting, `failNext` makes the next reading fail as the reader does when the AI
 * gives no answer, and `breakNext` drops the next stream's connection. Requests to another
 * origin than the page's are refused and listed in `blocked`.
 */
async function fakeServer(context: BrowserContext, origin: string) {
  const documents: Record<string, unknown>[] = [];
  const tables = new Map<string, { candidate: unknown; reviewed?: unknown }>();
  const readings: {
    role: string;
    filename: string;
    stored_file: { id: string; sha256: string };
  }[] = [];
  const stored = fakeStoredFiles();
  const confirmations: { path: string; body: Record<string, unknown> }[] = [];
  const unknown: string[] = [];
  const blocked: string[] = [];
  const state = {
    failNext: false,
    breakNext: false,
    hold: undefined as Promise<void> | undefined,
    /** The next reading, or the next upload, is refused as the server refuses it. */
    refuseNext: undefined as { status: number; code: string } | undefined,
    refuseUpload: undefined as { status: number; code: string } | undefined,
  };
  const uploads: string[] = [];
  let sequence = 0;
  const stamp = () => `2026-11-30T10:00:${String(++sequence).padStart(2, "0")}+07:00`;
  const procurement = () => ({
    ...PROCUREMENT,
    function_name: "Asset Operation Kalimantan",
    category: "Jasa",
    revision: 2,
    created_at: "2026-11-30T09:00:00+07:00",
    oe_status: documents.some((d) => d.role === "OE") ? "uploaded" : "none",
    vendors: [
      {
        ...VENDOR,
        procurement_id: PROCUREMENT.id,
        created_at: "2026-11-30T09:01:00+07:00",
      },
    ],
  });

  await context.route(
    (url) => url.origin !== origin,
    (route) => {
      blocked.push(new URL(route.request().url()).origin);
      return route.abort();
    },
  );
  await context.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const endpoint = url.pathname.replace(/^\/api/, "");
    const method = request.method();
    // Files come in parts as stored uploads (data-contracts §23); their bodies are raw bytes.
    if (endpoint.startsWith("/stored-files")) {
      const raw = request.postDataBuffer();
      const answer = stored.handle(url.pathname, {
        method,
        body:
          method === "PUT" && raw
            ? raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)
            : request.postData(),
      })!;
      return route.fulfill({ status: answer.status, json: await answer.json() });
    }
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    const empty = { items: [] };
    if (method === "GET") {
      if (endpoint === "/session")
        return route.fulfill({ json: { status: "SIGNED_IN", account: ACCOUNT } });
      if (endpoint === "/procurements") return route.fulfill({ json: { items: [procurement()] } });
      if (endpoint === "/documents") return route.fulfill({ json: { items: documents } });
      if (endpoint === "/drive") return route.fulfill({ json: { links: [], batches: [] } });
      if (endpoint === "/bank/summary")
        return route.fulfill({ json: { reference_count: 0, units: [] } });
      if (
        [
          "/activities",
          "/hea/preferences",
          "/hea/evaluations",
          "/price-deviation/evaluations",
          "/bank/historical-documents",
        ].includes(endpoint)
      )
        return route.fulfill({ json: empty });
    }
    if (endpoint === "/spreadsheet-readings/stream" && method === "POST") {
      readings.push(body as (typeof readings)[number]);
      const hold = state.hold;
      state.hold = undefined;
      if (hold) await hold;
      const refused = state.refuseNext;
      state.refuseNext = undefined;
      if (refused) return refuse(route, refused.status, refused.code).catch(() => undefined);
      const sheet = body.role === "OE" ? OE_SHEET : OFFER_SHEET;
      const steps = [
        ": ping\r\n\r\n",
        message("progress", { step: "OPEN", done: 0, parts: 1, seconds: 8 }),
        message("progress", { step: "READ", done: 1, parts: 1, seconds: 8 }),
        message("progress", { step: "CHECK", done: 1, parts: 1, seconds: 8 }),
      ];
      const failed = state.failNext;
      state.failNext = false;
      const broken = state.breakNext;
      state.breakNext = false;
      // A reading the page cancelled meanwhile has nobody to answer.
      return (
        broken
          ? route.abort("connectionreset")
          : route.fulfill({
              contentType: "text/event-stream",
              body: [
                ...steps,
                failed
                  ? message("error", { status: 503, code: "SPREADSHEET_NOT_READ" })
                  : message("result", {
                      document_kind: body.role,
                      sheet_id: sheet.id,
                      sheets: [sheet],
                    }),
              ].join(""),
            })
      ).catch(() => undefined);
    }
    if (endpoint === `/procurements/${PROCUREMENT.id}/spreadsheets` && method === "POST") {
      const refused = state.refuseUpload;
      state.refuseUpload = undefined;
      if (refused) return refuse(route, refused.status, refused.code);
      // The server takes the table it chose from its reading of the stored upload.
      const file = stored.take(body.stored_file);
      if (file instanceof Response)
        return route.fulfill({ status: file.status, json: await file.json() });
      const sheet = body.role === "OE" ? OE_SHEET : OFFER_SHEET;
      if (body.sheet || body.content || body.sheet_id !== sheet.id)
        return refuse(route, 422, "INVALID_SHEET");
      const kept = {
        id: `doc-${++sequence}`,
        procurement_id: PROCUREMENT.id,
        vendor_id: body.vendor_id ?? null,
        role: body.role,
        original_filename: body.filename,
        content_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        byte_size: file.byteLength,
        sha256: "b".repeat(64),
        uploaded_at: stamp(),
        uploaded_by: { account_id: ACCOUNT.id, name: ACCOUNT.name },
        superseded_by: null,
        removed_at: null,
        extraction: null,
        review: null,
        spreadsheet: {
          revision: 1,
          status: "REVIEW_REQUIRED",
          acknowledged: false,
          sheet: { id: sheet.id, name: sheet.name, row_count: sheet.rows.length },
          warnings: sheet.warnings,
        },
      };
      documents.push(kept);
      uploads.push(kept.original_filename as string);
      tables.set(kept.id, { candidate: sheet });
      return route.fulfill({ status: 201, json: kept });
    }
    const documentPath = new RegExp(
      `^/procurements/${PROCUREMENT.id}/documents/([^/]+)(/spreadsheet(?:/confirmation)?|/content)$`,
    ).exec(endpoint);
    const named = documents.find((d) => d.id === documentPath?.[1]);
    if (documentPath && named) {
      const review = named.spreadsheet as Record<string, unknown>;
      const table = tables.get(named.id as string)!;
      if (documentPath[2] === "/content")
        return route.fulfill({
          contentType: named.content_type as string,
          body: await readFile(path.resolve("public/files", named.original_filename as string)),
        });
      if (documentPath[2] === "/spreadsheet" && method === "GET")
        return route.fulfill({
          json: {
            ...review,
            candidate: table.candidate,
            reviewed: table.reviewed ?? null,
            edits: [],
          },
        });
      if (documentPath[2] === "/spreadsheet/confirmation" && method === "POST") {
        confirmations.push({ path: endpoint, body });
        if (body.expected_revision !== review.revision) return refuse(route, 409, "STALE_REVISION");
        Object.assign(review, {
          revision: (review.revision as number) + 1,
          status: "CONFIRMED",
          acknowledged: body.acknowledged,
        });
        table.reviewed = table.candidate;
        return route.fulfill({ json: named });
      }
    }
    unknown.push(`${method} ${endpoint}`);
    return refuse(route, 404, "RESOURCE_NOT_FOUND");
  });
  return { readings, confirmations, uploads, unknown, blocked, state, stored };
}

/** A promise the test resolves, to hold the reader's answer while the page waits. */
function gate() {
  let open!: () => void;
  const closed = new Promise<void>((resolve) => (open = resolve));
  return { closed, open };
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** A sheet line in the uraian tree, with its labels; a Keterangan sits inside its item's row. */
const cell = (page: Page, row: number) =>
  page.getByRole("tree", { name: "Daftar item" }).locator(`[data-source-row="${row}"]`).first();
const bodyRows = (page: Page) => page.getByRole("treeitem");
const file = (name: string) => path.resolve("public/files", name);

const STEPS = [
  "Berkas diterima",
  "Membaca isi sheet",
  "Mengenali susunan tabel",
  "Memeriksa hitungan",
];

/** The reader's steps on the upload card in `card`. */
const stepsOf = (card: Page | Locator) => card.getByRole("list", { name: "Langkah membaca" });

/**
 * Picks `name` in `input` while the reader holds its answer: the card in `card` shows the file
 * and the reader's steps, the first under way.
 */
async function uploadWhileReading(
  server: Awaited<ReturnType<typeof fakeServer>>,
  input: Locator,
  name: string,
  card: Page | Locator,
) {
  const reader = gate();
  server.state.hold = reader.closed;
  await input.setInputFiles(file(name));
  await expect(card.getByText(name, { exact: true })).toBeVisible();
  await expect(stepsOf(card).getByRole("listitem")).toHaveText(STEPS);
  await expect(stepsOf(card).locator('[aria-current="step"]')).toHaveText("Berkas diterima");
  return reader.open;
}

/** The body the review's Konfirmasi sent: the first revision, its sheet warning acknowledged. */
const FIRST_CONFIRMATION = { expected_revision: 1, acknowledged: true };

/** Narrows the review to the labelled rows and back; `labelled` is the source row of the label. */
async function filterToLabels(page: Page, labelled: number, unlabelled: number) {
  const all = await bodyRows(page).count();
  await button(page, "Perlu dicek 1").click();
  await expect(button(page, "Perlu dicek 1")).toHaveAttribute("aria-pressed", "true");
  await expect(cell(page, labelled)).toBeVisible();
  await expect(cell(page, unlabelled)).toHaveCount(0);
  expect(await bodyRows(page).count()).toBeLessThan(all);
  await page.getByRole("button", { name: /^Semua \d+$/ }).click();
  await expect(bodyRows(page)).toHaveCount(all);
}

/** Konfirmasi, which takes the Evaluator back to the Pengadaan. */
async function confirm(page: Page) {
  await button(page, "Konfirmasi").click();
  await expect(page).not.toHaveURL(/\/review\//);
}

test("an OE and a Rincian Penawaran are read on the server, labelled and confirmed", async ({
  page,
  context,
}, info) => {
  const server = await fakeServer(context, new URL(info.project.use.baseURL!).origin);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(`/pengadaan/${PROCUREMENT.id}`);
  await expect(page.getByRole("heading", { level: 1, name: PROCUREMENT.name })).toBeVisible();

  const oeInput = () => page.getByLabel("Pilih berkas dokumen", { exact: true });

  await test.step("OE: langkah di kartu, Batal", async () => {
    const answer = await uploadWhileReading(server, oeInput(), OE_FILE, page);
    await expect(page).toHaveURL(new RegExp(`/pengadaan/${PROCUREMENT.id}$`));
    await page.screenshot({ path: info.outputPath("oe-reading.png") });
    await button(page, "Batal").click();
    await expect(stepsOf(page)).toHaveCount(0);
    answer();
    await expect(oeInput()).toBeEnabled();
    // Nothing was uploaded.
    expect(server.uploads).toEqual([]);
  });

  await test.step("OE: gagal baca, Coba lagi, aliran putus dikirim ulang", async () => {
    server.state.failNext = true;
    await oeInput().setInputFiles(file(OE_FILE));
    await expect(page.getByText("Berkas belum bisa dibaca.", { exact: true })).toBeVisible();
    await expect(page.locator(".toast")).toContainText(`${OE_FILE}: Berkas belum bisa dibaca.`);
    await page.screenshot({ path: info.outputPath("oe-not-read.png") });
    server.state.breakNext = true;
    await button(page, "Coba lagi").click();
    // Done while the Evaluator is on the Pengadaan: the card and a notification offer Lihat.
    await expect(page.getByText("Siap direview", { exact: true })).toBeVisible();
    await expect(page.locator(".toast")).toHaveText(`${OE_FILE} siap direview.Lihat`);
    await page.screenshot({ path: info.outputPath("oe-ready.png") });
    expect(server.uploads).toEqual([]);
    await button(page, `Lihat ${OE_FILE}`).click();
    await expect(page).toHaveURL(/\/review\/doc-/);
    // The same file went each time, as the OE of this Pengadaan, and nothing else read it; the
    // broken stream was sent once more without asking.
    expect(server.readings.map(({ role, filename }) => [role, filename])).toEqual([
      ["OE", OE_FILE],
      ["OE", OE_FILE],
      ["OE", OE_FILE],
      ["OE", OE_FILE],
    ]);
    // Sent once as a stored upload, which every reading named.
    const sent = server.stored.fileOf(server.readings[3].stored_file.id)!;
    expect(sent.equals(await readFile(file(OE_FILE)))).toBe(true);
    expect(server.readings[2].stored_file).toEqual(server.readings[3].stored_file);
    expect(server.stored.files()).toHaveLength(1);
    expect(server.uploads).toEqual([OE_FILE]);
  });

  await test.step("OE: label, filter Perlu dicek, peringatan sheet, Konfirmasi", async () => {
    await expect(page.getByRole("tree", { name: "Daftar item" })).toBeVisible();
    await expect(page.getByText(OE_WARNING)).toBeVisible();
    await expect(cell(page, 12)).toContainText(OE_LABEL.reason);
    await expect(cell(page, 11)).not.toContainText(OE_LABEL.reason);
    await page.screenshot({ path: info.outputPath("oe-review.png") });
    await filterToLabels(page, 12, 11);
    await confirm(page);
    expect(server.confirmations).toHaveLength(1);
    expect(server.confirmations[0].body).toMatchObject(FIRST_CONFIRMATION);
    // The confirmed table, read again from the server, keeps its label.
    await page.getByRole("link", { name: "Lihat", exact: true }).click();
    await expect(cell(page, 12)).toContainText(OE_LABEL.reason);
    await expect(button(page, "Konfirmasi")).toHaveCount(0);
    await button(page, "Kembali ke pengadaan").click();
    await expect(page).not.toHaveURL(/\/review\//);
  });

  await test.step("Rincian Penawaran: dibaca di belakang, Lihat di notifikasi", async () => {
    const vendorDocuments = () =>
      page.getByRole("link", { name: `${VENDOR.name} · Buka dokumen`, exact: true }).click();
    await vendorDocuments();
    const slot = page.getByRole("dialog").getByRole("region", { name: "Rincian Penawaran" });
    const answer = await uploadWhileReading(
      server,
      slot.getByLabel("Unggah Rincian Penawaran", { exact: true }),
      OFFER_FILE,
      slot,
    );
    await page.screenshot({ path: info.outputPath("offer-reading-card.png") });
    // Elsewhere in PRISM the reading goes on; back on the Pengadaan its slot shows the steps.
    await button(page, "Tutup dokumen vendor").click();
    await page.getByRole("link", { name: "Semua pengadaan", exact: true }).click();
    await expect(page).toHaveURL(/\/pengadaan$/);
    await page.goBack();
    await vendorDocuments();
    await expect(stepsOf(slot).getByRole("listitem")).toHaveText(STEPS);
    answer();
    await expect(slot.getByText("Siap direview", { exact: true })).toBeVisible();
    await expect(page.getByText(`${OFFER_FILE} siap direview.`)).toBeVisible();
    await page.screenshot({ path: info.outputPath("offer-ready.png") });
    expect(server.uploads).toEqual([OE_FILE]);
    // The Vendor dialog hides the rest of the page from assistive tools, not from the pointer.
    await page.locator(".toast .toast-action").click();
    await expect(page).toHaveURL(/\/review\/doc-/);
    expect(server.readings.at(-1)).toMatchObject({ role: "VENDOR_BID", filename: OFFER_FILE });
    await expect(page.getByText(OFFER_WARNING)).toBeVisible();
    await expect(cell(page, 10)).toContainText(OFFER_LABEL.reason);
    await page.screenshot({ path: info.outputPath("offer-review.png") });
    await filterToLabels(page, 10, 9);
    await confirm(page);
    expect(server.confirmations).toHaveLength(2);
    expect(server.confirmations[1].body).toMatchObject(FIRST_CONFIRMATION);
    await page
      .getByRole("dialog")
      .getByRole("link", { name: "Buka Rincian Penawaran", exact: true })
      .click();
    await expect(cell(page, 10)).toContainText(OFFER_LABEL.reason);
    await expect(button(page, "Konfirmasi")).toHaveCount(0);
  });

  expect(server.readings).toHaveLength(5);
  expect(server.uploads).toEqual([OE_FILE, OFFER_FILE]);
  expect(server.unknown).toEqual([]);
  expect(server.blocked).toEqual([]);
  expect(errors).toEqual([]);
});

test("a reading asks before the tab closes, may be read again after a server failure, and cancelled after a refused upload", async ({
  page,
  context,
}, info) => {
  const server = await fakeServer(context, new URL(info.project.use.baseURL!).origin);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`/pengadaan/${PROCUREMENT.id}`);
  await expect(page.getByRole("heading", { level: 1, name: PROCUREMENT.name })).toBeVisible();
  const oeInput = () => page.getByLabel("Pilih berkas dokumen", { exact: true });

  await test.step("tab ditutup saat berkas dibaca: browser bertanya", async () => {
    const answer = await uploadWhileReading(server, oeInput(), OE_FILE, page);
    // The browser asks only on a page the Evaluator has used.
    await page.getByRole("heading", { level: 1, name: PROCUREMENT.name }).click();
    const asked = page.waitForEvent("dialog");
    await page.close({ runBeforeUnload: true });
    const dialog = await asked;
    expect(dialog.type()).toBe("beforeunload");
    await dialog.dismiss();
    expect(page.isClosed()).toBe(false);
    await button(page, "Batal").click();
    answer();
  });

  await test.step("server gagal: Coba lagi di kartu", async () => {
    server.state.refuseNext = { status: 500, code: "INTERNAL_ERROR" };
    await oeInput().setInputFiles(file(OE_FILE));
    await expect(page.getByText("Berkas belum bisa dibaca.", { exact: true })).toBeVisible();
    server.state.refuseUpload = { status: 404, code: "PROCUREMENT_NOT_FOUND" };
    await button(page, "Coba lagi").click();
    await button(page, `Lihat ${OE_FILE}`).click();
  });

  await test.step("unggah ditolak: pesan galat dengan Coba lagi dan Batalkan", async () => {
    await expect(page.getByText("Pengadaan tidak ditemukan.", { exact: true })).toBeVisible();
    await expect(button(page, "Coba lagi")).toBeVisible();
    await page.screenshot({ path: info.outputPath("oe-upload-refused.png") });
    await button(page, "Batalkan").click();
    await expect(page.getByText("Pengadaan tidak ditemukan.", { exact: true })).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/pengadaan/${PROCUREMENT.id}$`));
    await expect(oeInput()).toBeEnabled();
  });

  expect(server.readings).toHaveLength(3);
  expect(server.uploads).toEqual([]);
  expect(server.unknown).toEqual([]);
  expect(server.blocked).toEqual([]);
  expect(errors).toEqual([]);
});
