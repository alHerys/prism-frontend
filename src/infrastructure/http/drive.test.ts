// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createHttpClient } from "./client";
import {
  createServerDriveFolders,
  driveServerModule,
  readDriveOverview,
  toDriveBatch,
  withStoredSources,
} from "./drive";
import { createFolderIntakeUseCases } from "../../modules/documents/application/folder-use-cases";
import { createDriveBatchUseCases } from "../../modules/documents/application/drive-batch-use-cases";
import { createFolderCheckStore } from "../local/documents/folder-check-store";
import { createDriveBatchStore } from "../local/documents/drive-batch-store";
import { createIntakeAssets } from "../local/intake/intake-assets";
import { createLocalServices } from "../local/services";
import { LocalStore } from "../local/state/store";
import { driveItemStatus } from "../../modules/documents/domain/drive-batch";
import type { DriveA5Item } from "../../modules/documents/domain/drive-batch";

const FILE_A = "11111111-1111-4111-8111-111111111111";
const FILE_B = "22222222-2222-4222-8222-222222222222";
const FILE_C = "33333333-3333-4333-8333-333333333333";
const HASH = "a".repeat(64);
const PDF = new TextEncoder().encode("%PDF-1.7 sintetis");
const FOLDER = {
  id: "folder-a",
  name: "Perbaikan Dermaga Fiktif",
  url: "https://drive.google.com/drive/folders/folder-a",
};
const figure = (value: string, quote = value) => ({ value, quote, page: 1 });

const wireFile = (overrides: Record<string, unknown>) => ({
  format: "XLSX",
  byte_size: 100,
  version: "1",
  vendor_name: null,
  problem: null,
  already_present: false,
  source_url: null,
  ...overrides,
});
const OE = wireFile({
  id: "f-oe",
  name: "OE-Perbaikan-Dermaga.xlsx",
  role: "OE",
  sheets: ["RAB"],
  source_url: `/api/drive/files/${FILE_A}/content`,
});
const A5 = wireFile({
  id: "f-a5",
  name: "Form-A5-Karang.pdf",
  format: "PDF",
  byte_size: PDF.byteLength,
  role: "FORM_A5",
  vendor_name: "PT Karang Fiktif",
  source_url: `/api/drive/files/${FILE_B}/content`,
  form_a5: {
    vendor_name: "PT Karang Fiktif",
    vendor_quote: "PT Karang Fiktif",
    hpb: figure("1000", "1.000"),
    hpj: figure("2000", "2.000"),
    knb: figure("50"),
    tkdn_barang: figure("0.4", "40%"),
    tkdn_jasa: figure("0.6", "60%"),
    komponen_biaya: null,
  },
});
const BID = wireFile({
  id: "f-bid",
  name: "Penawaran-Karang.xlsx",
  role: "VENDOR_BID",
  vendor_name: "PT Karang Fiktif",
  sheets: ["Penawaran"],
  source_url: `/api/drive/files/${FILE_C}/content`,
});
const READY = {
  status: "READY",
  check_id: "check-1",
  folder: FOLDER,
  used_by: [],
  files: [OE, A5, BID],
};

const LISTED = {
  status: "LISTED",
  check_id: "check-1",
  folder: FOLDER,
  used_by: [],
  items: [
    { id: "f-oe", name: "OE-Perbaikan-Dermaga.xlsx", format: "XLSX", readable: true, chosen: true },
    { id: "f-a5", name: "Form-A5-Karang.pdf", format: "PDF", readable: true, chosen: true },
    {
      id: "f-bid",
      name: "Penawaran-Karang.xlsx",
      format: "XLSX",
      readable: true,
      chosen: false,
      before: "READ",
    },
    { id: "sub", name: "Arsip", format: "FOLDER", readable: false, chosen: false },
  ],
};
const reading = (read: number, total: number) => ({
  status: "RUNNING",
  check_id: "check-1",
  progress: {
    read,
    total,
    files: [
      { id: "f-oe", name: "OE-Perbaikan-Dermaga.xlsx", state: "DONE", role: "OE", problem: null },
      {
        id: "f-a5",
        name: "Form-A5-Karang.pdf",
        state: "READING",
        step: "READ",
        done: 1,
        parts: 2,
        seconds: 12,
      },
    ],
  },
});

/** A pretend PRISM backend: a check listed after one poll, then read for `steps` polls. */
function backend(steps = 2) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  let polls = 0;
  let reads = false;
  const overview = { links: [] as unknown[], batches: [] as unknown[] };
  const request = vi.fn(async (url: string, init: RequestInit): Promise<Response> => {
    const method = init.method ?? "GET";
    const path = url.replace(/^\/api/, "");
    calls.push({ method, path, body: init.body ? JSON.parse(String(init.body)) : undefined });
    if (path === "/procurements/proc-1/drive/checks" && method === "POST")
      return Response.json(
        { status: "RUNNING", check_id: "check-1", progress: { read: 0, total: 0 } },
        { status: 202 },
      );
    if (path === "/procurements/proc-1/drive/checks/check-1/read" && method === "POST") {
      reads = true;
      polls = 0;
      return Response.json(reading(0, steps), { status: 202 });
    }
    if (path === "/procurements/proc-1/drive/checks/check-1" && method === "GET") {
      if (!reads) return Response.json(LISTED);
      polls += 1;
      if (polls < steps) return Response.json(reading(polls, steps));
      return Response.json(READY);
    }
    if (method === "DELETE" || path.endsWith("/skip")) return new Response(null, { status: 204 });
    if (path === "/drive/takes") return Response.json({ batch_id: "batch-1" }, { status: 201 });
    if (path === "/drive") return Response.json(overview);
    return Response.json(
      { error: { code: "RESOURCE_NOT_FOUND", message: "", issues: [] } },
      {
        status: 404,
      },
    );
  });
  const files = vi.fn(async (url: string) => {
    if (url === `/api/drive/files/${FILE_B}/content`) return new Response(PDF);
    if (url.startsWith("/api/drive/files/")) return new Response(new Uint8Array([80, 75, 3, 4]));
    return new Response(null, { status: 404 });
  });
  const client = createHttpClient({ baseUrl: "/api", request });
  return { calls, client, files, overview };
}

describe("server Drive folder port", () => {
  it("lists the folder on the server, then reads the chosen files with their progress", async () => {
    const { client, calls, files } = backend(3);
    const drive = createServerDriveFolders({ client, fetchFile: files, pollInterval: 1 });
    const listing = await drive.list(
      {
        procurementId: "proc-1",
        link: "https://drive.google.com/drive/folders/folder-a",
        sinceTakeId: "take-0",
      },
      "request-1",
    );
    expect(calls[0]).toEqual({
      method: "POST",
      path: "/procurements/proc-1/drive/checks",
      body: { link: "https://drive.google.com/drive/folders/folder-a", since_take_id: "take-0" },
    });
    expect(listing).toEqual({
      status: "LISTED",
      checkId: "check-1",
      folder: FOLDER,
      usedBy: [],
      items: [
        {
          id: "f-oe",
          name: "OE-Perbaikan-Dermaga.xlsx",
          format: "XLSX",
          readable: true,
          chosen: true,
        },
        { id: "f-a5", name: "Form-A5-Karang.pdf", format: "PDF", readable: true, chosen: true },
        {
          id: "f-bid",
          name: "Penawaran-Karang.xlsx",
          format: "XLSX",
          readable: true,
          chosen: false,
          before: "READ",
        },
        { id: "sub", name: "Arsip", format: "FOLDER", readable: false, chosen: false },
      ],
    });
    const progress = vi.fn();
    const check = await drive.read(
      { procurementId: "proc-1", checkId: "check-1", fileIds: ["f-oe", "f-a5"] },
      "request-2",
      progress,
    );
    expect(calls.at(-4)).toEqual({
      method: "POST",
      path: "/procurements/proc-1/drive/checks/check-1/read",
      body: { file_ids: ["f-oe", "f-a5"] },
    });
    expect(progress.mock.calls.map(([p]) => p.read)).toEqual([0, 1, 2]);
    expect(progress.mock.calls[0][0].files).toEqual([
      { id: "f-oe", name: "OE-Perbaikan-Dermaga.xlsx", state: "DONE", role: "OE", problem: null },
      {
        id: "f-a5",
        name: "Form-A5-Karang.pdf",
        state: "READING",
        step: "READ",
        done: 1,
        parts: 2,
        seconds: 12,
      },
    ]);
    expect(check.status).toBe("READY");
    if (check.status !== "READY") return;
    expect(check.files.map((f) => [f.id, f.role, f.sourceUrl])).toEqual([
      ["f-oe", "OE", `/api/drive/files/${FILE_A}/content`],
      ["f-a5", "FORM_A5", `/api/drive/files/${FILE_B}/content`],
      ["f-bid", "VENDOR_BID", `/api/drive/files/${FILE_C}/content`],
    ]);
  });

  it("Batal stops the reading on the server, and drop drops a listed check", async () => {
    const { client, calls, files } = backend(50);
    const drive = createServerDriveFolders({ client, fetchFile: files, pollInterval: 20 });
    const progress = vi.fn();
    const pending = drive.read(
      { procurementId: "proc-1", checkId: "check-1", fileIds: ["f-oe"] },
      "request-1",
      progress,
    );
    await vi.waitFor(() => expect(progress.mock.calls.length).toBeGreaterThanOrEqual(2));
    drive.cancel("request-1");
    await expect(pending).rejects.toThrow();
    await vi.waitFor(() =>
      expect(calls.at(-1)).toEqual({
        method: "DELETE",
        path: "/procurements/proc-1/drive/checks/check-1",
        body: undefined,
      }),
    );
    const before = calls.length;
    drive.drop("proc-1", "check-2");
    await vi.waitFor(() =>
      expect(calls.slice(before)).toEqual([
        { method: "DELETE", path: "/procurements/proc-1/drive/checks/check-2", body: undefined },
      ]),
    );
  });

  it("takes, skips and forgets through the server, and reads the bytes it kept", async () => {
    const { client, calls, files } = backend();
    const drive = createServerDriveFolders({ client, fetchFile: files, pollInterval: 1 });
    expect(await drive.take({ checkId: "check-1", oeFileId: "f-oe" })).toEqual({
      batchId: "batch-1",
    });
    expect(calls.at(-1)).toEqual({
      method: "POST",
      path: "/drive/takes",
      body: { check_id: "check-1", oe_file_id: "f-oe" },
    });
    await drive.skip!("batch-1", "f-a5");
    expect(calls.at(-1)?.path).toBe("/drive/batches/batch-1/items/f-a5/skip");
    await drive.forget!("proc-1");
    expect(calls.at(-1)).toMatchObject({
      method: "DELETE",
      path: "/procurements/proc-1/drive/link",
    });

    const check = readDriveOverview({ links: [], batches: [] });
    expect(check).toEqual({ links: [], batches: [] });
    const source = await drive.source({
      ...(await (async () => {
        const answer = await drive.read(
          { procurementId: "proc-1", checkId: "check-1", fileIds: ["f-oe"] },
          "request-2",
        );
        if (answer.status !== "READY") throw new Error("not ready");
        return answer.files[0];
      })()),
    });
    expect(files).toHaveBeenLastCalledWith(`/api/drive/files/${FILE_A}/content`);
    expect(source.name).toBe("OE-Perbaikan-Dermaga.xlsx");
    expect(source.size).toBe(4);
    expect(source.stored).toEqual({ driveFileId: FILE_A });
  });
});

const BATCH = {
  id: "batch-1",
  procurement_id: "proc-1",
  created_at: "2026-11-22T01:00:00+00:00",
  folder: FOLDER,
  items: [
    {
      file: OE,
      vendor: null,
      sha256: HASH,
      status: "READY",
      document: { id: "doc-oe", revision: 1 },
    },
    {
      file: A5,
      vendor: "PT Karang Fiktif",
      sha256: HASH,
      status: "DONE",
      document: { id: "doc-a5", revision: 2 },
    },
    { file: BID, vendor: "PT Karang Fiktif", sha256: HASH, status: "READY", document: null },
  ],
};
const LINK = {
  procurement_id: "proc-1",
  link: "https://drive.google.com/drive/folders/folder-a",
  folder: FOLDER,
  last_take: { id: "batch-1", at: "2026-11-22T01:00:00+00:00" },
  taken: ["f-oe", "f-a5", "f-bid"],
};

describe("review batches kept on the server", () => {
  it("become the batch the review page works on", async () => {
    const assets = withStoredSources(createIntakeAssets());
    const { files } = backend();
    const { batches } = readDriveOverview({ links: [LINK], batches: [BATCH] });
    const batch = toDriveBatch(batches[0], assets.keep, files);
    expect(batch.items.map((item) => [item.kind, item.id, item.phase])).toEqual([
      ["OE", "f-oe", "ready"],
      ["FORM_A5", "f-a5", "confirmed"],
      ["OFFER", "f-bid", "ready"],
    ]);
    expect(batch.items[0]).toMatchObject({ document: { id: "doc-oe", revision: 1 } });
    const a5 = batch.items[1] as DriveA5Item;
    expect(a5.source).toEqual({
      id: `drive-file-${FILE_B}`,
      name: "Form-A5-Karang.pdf",
      sha256: HASH,
      path: `/api/drive/files/${FILE_B}/content`,
    });
    expect(a5.values.hpb).toBe("1000");
    // The PDF is read from the server when the publication needs it.
    const bytes = await assets.file(a5.source.id).arrayBuffer();
    expect(new Uint8Array(bytes)).toEqual(PDF);
  });

  it("start a file the server could not read as failed, so Coba lagi reads it", () => {
    const assets = withStoredSources(createIntakeAssets());
    const { files } = backend();
    const unread = { ...BID, not_read: true };
    const { batches } = readDriveOverview({
      links: [LINK],
      batches: [{ ...BATCH, items: [{ ...BATCH.items[2], file: unread }] }],
    });
    expect(batches[0].items[0].file.notRead).toBe(true);
    const batch = toDriveBatch(batches[0], assets.keep, files);
    expect(batch.items[0]).toMatchObject({ kind: "OFFER", error: "Berkas belum bisa dibaca." });
    expect(driveItemStatus(batch, batch.items[0])).toBe("gagal");
  });

  it("are loaded once per tab; batches the page already works on stay as they are", async () => {
    const { client, files, overview } = backend();
    overview.links.push(LINK);
    overview.batches.push(BATCH);
    const module = driveServerModule({ fetchFile: files, pollInterval: 1 });
    const store = new LocalStore();
    const services = module.connect!(createLocalServices(store), {
      client,
      store,
      reload: async () => {},
    });
    (await module.load!(client))(store.state);
    expect(services.folders.store.getSnapshot().links).toEqual([
      {
        procurementId: "proc-1",
        link: LINK.link,
        folder: FOLDER,
        lastTake: { id: "batch-1", at: LINK.last_take.at },
        taken: ["f-oe", "f-a5", "f-bid"],
      },
    ]);
    const [loaded] = services.folders.batches.getSnapshot().batches;
    expect(loaded.id).toBe("batch-1");
    // The page marks something on the batch; the next load keeps it.
    services.folders.batches.replace({
      batches: [{ ...loaded, items: loaded.items.map((i) => ({ ...i, error: "dibuka" })) }],
    });
    (await module.load!(client))(store.state);
    expect(services.folders.batches.getSnapshot().batches).toHaveLength(1);
    expect(services.folders.batches.getSnapshot().batches[0].items[0]).toMatchObject({
      error: "dibuka",
    });
    // The server port replaced the demo adapter: demo links are not answered in the browser.
    expect(services.folders.drive.skip).toBeTypeOf("function");
  });
});

describe("Folder Pengadaan use cases on the server port", () => {
  it("check, read, take, skip and Ganti link reach the server", async () => {
    const { client, calls, files } = backend(1);
    const drive = createServerDriveFolders({ client, fetchFile: files, pollInterval: 1 });
    const store = createFolderCheckStore();
    const batches = createDriveBatchStore();
    const assets = createIntakeAssets();
    const folders = createFolderIntakeUseCases({ store, drive, batches, assets });
    folders.edit("proc-1", "https://drive.google.com/drive/folders/folder-a");
    await folders.check("proc-1");
    expect(store.getSnapshot().checks[0]).toMatchObject({ phase: "choosing" });
    await folders.read("proc-1", ["f-oe", "f-a5"]);
    expect(store.getSnapshot().checks[0]).toMatchObject({ phase: "ready", summary: true });
    folders.showResult("proc-1");
    const batchId = await folders.take("proc-1", null);
    expect(batchId).toBe("batch-1");
    expect(calls.find((c) => c.path === "/drive/takes")?.body).toEqual({
      check_id: "check-1",
      oe_file_id: "f-oe",
    });
    expect(batches.getSnapshot().batches[0].items.map((i) => i.id)).toEqual([
      "f-oe",
      "f-a5",
      "f-bid",
    ]);
    expect(store.getSnapshot().links[0]).toMatchObject({ lastTake: { id: "batch-1" } });

    const services = createLocalServices(new LocalStore());
    const review = createDriveBatchUseCases({
      store: batches,
      assets,
      extraction: services.intake.extraction,
      publication: services.intake.publication,
      drive,
      vendors: services.procurementGateway,
      ownerEstimate: services.ownerEstimate,
      offerSpreadsheet: services.offerSpreadsheet,
    });
    review.skip("batch-1", "f-a5");
    await vi.waitFor(() =>
      expect(calls.at(-1)?.path).toBe("/drive/batches/batch-1/items/f-a5/skip"),
    );
    folders.changeLink("proc-1");
    await vi.waitFor(() =>
      expect(calls.at(-1)).toMatchObject({
        method: "DELETE",
        path: "/procurements/proc-1/drive/link",
      }),
    );
    expect(store.getSnapshot().links).toEqual([]);
  });
});
