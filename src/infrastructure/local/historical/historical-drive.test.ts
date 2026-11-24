import { readFileSync, statSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { historicalFolderPreview } from "../../../modules/historical-prices/domain/historical-folder";
import { FOLDER_CHECK_ERRORS } from "../../../shared/kernel/drive-folder";
import { toDocument } from "../documents/document-mapping";
import { initializeSession } from "../fixtures/seed";
import {
  HISTORICAL_DRIVE_FOLDERS,
  HISTORICAL_FILE_SIZES,
} from "../fixtures/synthetic/historical-drive-folders";
import { LocalStore } from "../state/store";
import { createLocalHistoricalDrive } from "./historical-drive";
import { createHistoricalUploads, inBank } from "./historical-upload";

const folderLink = (id: string) => `https://drive.google.com/drive/folders/${id}`;
const SAMPLE = folderLink("contoh-oe-historis");
const read = vi.fn(async (url: string) => {
  const bytes = new Uint8Array(readFileSync(`public${url}`));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
});

/** A mock runtime: `prepared` opens with OE Historis 2024–2026 already published. */
function setup(prepared: boolean) {
  const store = new LocalStore();
  initializeSession(store, true, prepared);
  const uploads = createHistoricalUploads(store);
  const drive = createLocalHistoricalDrive({
    inBank: (hash) => inBank(store, hash),
    keep: async (files) => (await uploads.uploadMany(files)).map(toDocument),
    read,
    listingDelay: 0,
    fileDelay: 0,
    takeDelay: 0,
  });
  const drafts = () => store.state.documents.filter((d) => d.kind === "HISTORICAL_OE");
  return { store, drive, drafts };
}

async function ready(drive: ReturnType<typeof setup>["drive"], link = SAMPLE) {
  const check = await drive.check(link, "request");
  if (check.status !== "READY") throw new Error(check.errorCode);
  return check;
}

// jsdom has no object URLs; a Draft keeps its source under one.
beforeEach(() =>
  vi.stubGlobal(
    "URL",
    Object.assign(class extends URL {}, { createObjectURL: vi.fn(() => "blob:oe-historis") }),
  ),
);
afterEach(() => vi.unstubAllGlobals());

describe("local Drive adapter for OE Historis", () => {
  it("keeps the byte sizes of the synthetic OE Historis in step with public/files", () => {
    for (const [name, size] of Object.entries(HISTORICAL_FILE_SIZES))
      expect(statSync(`public/files/${name}`).size, name).toBe(size);
  });

  it("reads the sample folder: OE Historis 2023 as a Google Sheet, 2024–2026, and a file not used", async () => {
    const { drive } = setup(false);
    const progress = vi.fn();
    const check = await drive.check(SAMPLE, "request", progress);
    if (check.status !== "READY") throw new Error(check.errorCode);
    expect(check.folder).toMatchObject({ id: "contoh-oe-historis", url: SAMPLE });
    expect(progress).toHaveBeenLastCalledWith({ read: 5, total: 5 });
    const { oes, unused, taken } = historicalFolderPreview(check.files);
    expect(oes.map((f) => [f.name, f.format])).toEqual([
      ["OE Historis 2023", "GOOGLE_SHEET"],
      ["OE-Historis-2024.xlsx", "XLSX"],
      ["OE-Historis-2025.xlsx", "XLSX"],
      ["OE-Historis-2026.xlsx", "XLSX"],
    ]);
    expect(taken).toHaveLength(4);
    expect(unused.map(({ file, reason }) => [file.name, reason])).toEqual([
      ["Notulen rapat.docx", "UNSUPPORTED_FORMAT"],
    ]);
  });

  it("marks the OE Historis already in Bank Data OE as present", async () => {
    const { drive } = setup(true);
    const { oes, taken } = historicalFolderPreview((await ready(drive)).files);
    expect(oes.filter((f) => f.alreadyPresent).map((f) => f.name)).toEqual([
      "OE-Historis-2024.xlsx",
      "OE-Historis-2025.xlsx",
      "OE-Historis-2026.xlsx",
    ]);
    expect(taken.map((f) => f.name)).toEqual(["OE Historis 2023"]);
  });

  it("takes every OE not yet present as a Draft OE Historis of no Pengadaan", async () => {
    const { drive, drafts } = setup(true);
    const before = drafts().length;
    const records = await drive.take((await ready(drive)).checkId);
    expect(records.map((r) => [r.name, r.kind, r.procurementId, r.status, r.functionName])).toEqual(
      [
        [
          "OE Historis 2023.xlsx",
          "HISTORICAL_OE",
          "",
          "REVIEW_REQUIRED",
          "Supply & Distribution Kalimantan",
        ],
      ],
    );
    expect(drafts()).toHaveLength(before + 1);
    // Taken once, it is present on the next check.
    expect(historicalFolderPreview((await ready(drive)).files).taken).toEqual([]);
  });

  it("keeps nothing when one OE entered Bank Data OE after the check", async () => {
    const { drive, drafts, store } = setup(false);
    const check = await ready(drive);
    const uploads = createHistoricalUploads(store);
    const bytes = await read("/files/OE-Historis-2025.xlsx");
    await uploads.upload(
      { name: "OE-Historis-2025.xlsx", size: bytes.byteLength, arrayBuffer: async () => bytes },
      () => undefined,
    );
    await expect(drive.take(check.checkId)).rejects.toThrow("Sudah ada di Bank Data OE.");
    expect(drafts().map((d) => d.name)).toEqual(["OE-Historis-2025.xlsx"]);
  });

  it("marks the second copy of the same OE in one folder as a twin", async () => {
    const sample = HISTORICAL_DRIVE_FOLDERS["contoh-oe-historis"];
    if ("error_code" in sample) throw new Error("Folder contoh gagal.");
    const drive = createLocalHistoricalDrive({
      inBank: () => false,
      keep: async () => [],
      read,
      listingDelay: 0,
      fileDelay: 0,
      folders: {
        twins: {
          name: "Kembar",
          files: [sample.files[0], { ...sample.files[0], id: "copy", name: "Salinan.xlsx" }],
        },
      },
    });
    const { unused } = historicalFolderPreview((await ready(drive, folderLink("twins"))).files);
    expect(unused.map(({ file, reason }) => [file.name, reason])).toEqual([
      ["Salinan.xlsx", "DUPLICATE"],
    ]);
  });

  it("answers each error link, an unknown folder, and a link that is not a folder", async () => {
    const { drive } = setup(false);
    const failure = async (link: string) => {
      const check = await drive.check(link, "request");
      return check.status === "FAILED" ? check.errorCode : "READY";
    };
    // The link itself decides these three; every other error has a demo folder.
    const byLink = new Set(["NOT_A_DRIVE_LINK", "FILE_NOT_FOLDER", "NO_FOLDER_IN_LINK"]);
    for (const code of FOLDER_CHECK_ERRORS.filter((c) => !byLink.has(c))) {
      const id = Object.entries(HISTORICAL_DRIVE_FOLDERS).find(
        ([, folder]) => "error_code" in folder && folder.error_code === code,
      )?.[0];
      expect(id, code).toBeDefined();
      expect(await failure(folderLink(id!))).toBe(code);
    }
    expect(await failure(folderLink("tidak-ada"))).toBe("FOLDER_NOT_ACCESSIBLE");
    expect(await failure("https://docs.google.com/spreadsheets/d/abc")).toBe("FILE_NOT_FOLDER");
    expect(await failure("bukan link")).toBe("NOT_A_DRIVE_LINK");
    expect(await failure("https://drive.google.com/drive/my-drive")).toBe("NO_FOLDER_IN_LINK");
  });

  it("stops a check on cancel", async () => {
    const drive = createLocalHistoricalDrive({ inBank: () => false, keep: async () => [], read });
    const pending = drive.check(SAMPLE, "request");
    drive.cancel("request");
    await expect(pending).rejects.toThrow("Pemeriksaan dibatalkan.");
  });
});
