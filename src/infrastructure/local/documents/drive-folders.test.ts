import { readFileSync, statSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLocalDriveFolders, storedName } from "./drive-folders";
import { DRIVE_SAMPLE_FOLDERS } from "../fixtures/synthetic/drive-folders";
import type { SampleFile } from "../fixtures/synthetic/drive-folders";
import { FOLDER_FILE_PROBLEMS } from "../../../modules/documents/domain/folder";
import type {
  FolderCheck,
  FolderReadProgress,
  FolderFile,
} from "../../../modules/documents/domain/folder";
import type {
  DriveFolderPort,
  FolderCheckRequest,
} from "../../../modules/documents/application/folder-ports";

const request = (link: string) => ({ procurementId: "proc", link, sinceTakeId: null });
const LISTING = 700;
const PER_FILE = 100;
const adapter = () => createLocalDriveFolders({ listingDelay: LISTING, fileDelay: PER_FILE });
const COMPLETE = "https://drive.google.com/drive/folders/contoh-lengkap";

/** Lists a folder, then reads the files the choice starts with: the check as the Evaluator runs it. */
async function run(
  drive: DriveFolderPort,
  request: FolderCheckRequest,
  requestId: string,
  progress?: (progress: FolderReadProgress) => void,
): Promise<FolderCheck> {
  const listing = await drive.list(request, requestId);
  if (listing.status === "FAILED") return listing;
  const fileIds = listing.items.filter((item) => item.chosen).map((item) => item.id);
  return drive.read(
    { procurementId: request.procurementId, checkId: listing.checkId, fileIds },
    requestId,
    progress,
  );
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Checks a sample folder that answers READY, running the pauses. */
async function checked(drive: ReturnType<typeof createLocalDriveFolders>, link: string) {
  const pending = run(drive, request(link), "request");
  await vi.runAllTimersAsync();
  const check = await pending;
  if (check.status !== "READY") throw new Error("Folder contoh tidak terbaca.");
  return check;
}

/** Runs a check to its answer, noting whether it answered before the listing pause. */
async function answer(link: string) {
  const drive = adapter();
  let settled: FolderCheck | undefined;
  const pending = run(drive, request(link), "request").then((check) => (settled = check));
  await vi.advanceTimersByTimeAsync(LISTING - 1);
  const early = settled;
  await vi.runAllTimersAsync();
  await pending;
  return { early, check: settled! };
}

describe("local Drive folder adapter", () => {
  it("answers an unknown folder as not accessible, after a pause", async () => {
    const { early, check } = await answer("https://drive.google.com/drive/folders/1AbCdEf");
    expect(early).toBeUndefined();
    expect(check).toEqual({ status: "FAILED", errorCode: "FOLDER_NOT_ACCESSIBLE" });
  });

  it.each([
    ["contoh folder pengadaan", "NOT_A_DRIVE_LINK"],
    ["https://bit.ly/folder-pengadaan", "NOT_A_DRIVE_LINK"],
    ["https://drive.google.com/file/d/contoh-berkas/view?usp=sharing", "FILE_NOT_FOLDER"],
    ["https://docs.google.com/spreadsheets/d/contoh-sheet/edit", "FILE_NOT_FOLDER"],
    ["https://drive.google.com/drive/my-drive", "NO_FOLDER_IN_LINK"],
    ["https://drive.google.com/drive/recent", "NO_FOLDER_IN_LINK"],
    ["https://drive.google.com/drive/folders/contoh-tidak-bisa-dibuka", "FOLDER_NOT_ACCESSIBLE"],
    ["https://drive.google.com/drive/folders/contoh-sampah", "FOLDER_TRASHED"],
    ["https://drive.google.com/drive/folders/contoh-isi-tak-terbaca", "CONTENT_NOT_LISTABLE"],
    ["https://drive.google.com/drive/folders/contoh-dibatasi-admin", "ADMIN_RESTRICTED"],
    ["https://drive.google.com/drive/folders/contoh-kosong", "FOLDER_EMPTY"],
    ["https://drive.google.com/drive/u/1/folders/contoh-sibuk?usp=sharing", "DRIVE_BUSY"],
    ["https://drive.google.com/drive/folders/contoh-terhenti", "CHECK_INTERRUPTED"],
  ])("answers %s with %s", async (link, errorCode) => {
    const { early, check } = await answer(link);
    expect(early).toBeUndefined();
    expect(check).toEqual({ status: "FAILED", errorCode });
  });

  it("reads the chosen files one by one, with their steps, after listing the folder", async () => {
    const progress = vi.fn();
    let settled: FolderCheck | undefined;
    void run(adapter(), request(COMPLETE), "request", progress).then((check) => (settled = check));
    await vi.advanceTimersByTimeAsync(LISTING - 1);
    expect(progress).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    const first: FolderReadProgress = progress.mock.calls[0][0];
    expect(first).toMatchObject({ read: 0, total: 9 });
    expect(first.files?.every((file) => file.state === "WAITING")).toBe(true);
    const started: FolderReadProgress = progress.mock.calls[1][0];
    expect(started.files?.[0]).toMatchObject({ state: "READING", step: null });
    expect(started.files?.[1]).toMatchObject({ state: "WAITING" });
    await vi.runAllTimersAsync();
    const last: FolderReadProgress = progress.mock.lastCall?.[0];
    expect(last).toMatchObject({ read: 9, total: 9 });
    expect(last.files?.every((file) => file.state === "DONE")).toBe(true);
    expect(settled?.status).toBe("READY");
  });

  it("stops when cancelled, while listing or while reading files", async () => {
    const drive = adapter();
    const listing = run(drive, request(COMPLETE), "listing");
    const reading = vi.fn();
    const read = run(drive, request(COMPLETE), "reading", reading);
    const outcomes = Promise.allSettled([listing, read]);
    await vi.advanceTimersByTimeAsync(LISTING / 2);
    drive.cancel("listing");
    await vi.advanceTimersByTimeAsync(LISTING / 2 + PER_FILE * 2);
    drive.cancel("reading");
    await vi.runAllTimersAsync();
    const [first, second] = await outcomes;
    expect(first.status).toBe("rejected");
    expect(second.status).toBe("rejected");
    expect(reading).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("answers a complete folder with every input file and the Form A5 candidates", async () => {
    const { check } = await answer(COMPLETE);
    if (check.status !== "READY") throw new Error("Folder tidak terbaca.");
    expect(check.checkId).toMatch(/\S/);
    expect(check.folder).toEqual({
      id: "contoh-lengkap",
      name: "Penggantian Pipa Penyalur BBM Terminal",
      url: "https://drive.google.com/drive/folders/contoh-lengkap",
    });
    expect(check.usedBy).toEqual([]);
    expect(check.files.map((file) => [file.name, file.role, file.vendorName])).toEqual([
      ["OE-Penggantian-Pipa-Penyalur.xlsx", "OE", null],
      ["Form-A5-Tanjung-Arus-Pipindo.pdf", "FORM_A5", "PT Tanjung Arus Pipindo"],
      ["Penawaran-Tanjung-Arus-Pipindo.xlsx", "VENDOR_BID", "PT Tanjung Arus Pipindo"],
      ["Form-A5-Selat-Baruna-Konstruksi.pdf", "FORM_A5", "PT Selat Baruna Konstruksi"],
      ["Penawaran-Selat-Baruna-Konstruksi.xlsx", "VENDOR_BID", "PT Selat Baruna Konstruksi"],
      ["Form-A5-Lintang-Pesisir-Mekanikal.pdf", "FORM_A5", "CV Lintang Pesisir Mekanikal"],
      ["Penawaran-Lintang-Pesisir-Mekanikal.xlsx", "VENDOR_BID", "CV Lintang Pesisir Mekanikal"],
      ["Form-A5-Bumi-Kenanga-Rekayasa.pdf", "FORM_A5", "PT Bumi Kenanga Rekayasa"],
      ["Penawaran-Bumi-Kenanga-Rekayasa.xlsx", "VENDOR_BID", "PT Bumi Kenanga Rekayasa"],
    ]);
    expect(check.files[0]).toEqual({
      id: expect.stringMatching(/\S/),
      name: "OE-Penggantian-Pipa-Penyalur.xlsx",
      format: "XLSX",
      byteSize: 27080,
      version: expect.stringMatching(/\S/),
      role: "OE",
      vendorName: null,
      problem: null,
      alreadyPresent: false,
      sourceUrl: "/files/OE-Penggantian-Pipa-Penyalur.xlsx",
      sheets: ["Rekapitulasi", "Rincian OE"],
    });
    expect(check.files[2].sheets).toEqual(["Rekapitulasi", "BOQ"]);
    // Read as printed on the synthetic PDF, as decimal strings.
    expect(check.files[1].formA5).toMatchObject({
      vendorName: "PT Tanjung Arus Pipindo",
      values: {
        hpb: "3751691000",
        hpj: "2156541000",
        knb: "95000000",
        tkdn_barang: "0.418",
        tkdn_jasa: "0.364",
      },
      warnings: [],
    });
    expect(check.files[1].formA5?.values.komponen_biaya?.printed.offerTotal).toBe("6003232000");
  });

  it("gives every preview state a sample folder", async () => {
    const ready = async (folder: string) => {
      const { check } = await answer(`https://drive.google.com/drive/folders/${folder}`);
      if (check.status !== "READY") throw new Error(`${folder} tidak terbaca.`);
      return check;
    };
    const usable = (file: FolderFile) => !file.problem && file.role !== "OTHER";
    const mixed = await ready("contoh-campuran");
    expect(mixed.files.some((f) => f.format === "GOOGLE_SHEET" && f.role === "VENDOR_BID")).toBe(
      true,
    );
    expect(mixed.files.some((f) => usable(f) && f.role === "FORM_A5" && f.formA5 === null)).toBe(
      true,
    );
    expect(mixed.files.some((f) => usable(f) && f.role !== "OE" && !f.vendorName)).toBe(true);
    expect(
      (await ready("contoh-dua-oe")).files.filter((f) => usable(f) && f.role === "OE"),
    ).toHaveLength(2);
    expect((await ready("contoh-sudah-ada")).files.some((f) => f.alreadyPresent)).toBe(true);
    expect((await ready("contoh-tanpa-berkas")).files.filter(usable)).toEqual([]);
    expect((await ready("contoh-dipakai")).usedBy).toEqual([
      { procurementId: "proc-pipa-penyalur", name: "Penggantian Pipa Penyalur BBM Terminal" },
    ]);
    const problems = new Set(
      [mixed, await ready("contoh-berkas-bermasalah"), await ready("contoh-tanpa-berkas")]
        .flatMap((check) => check.files)
        .map((file) => file.problem),
    );
    // A subfolder and another kind of file are listed, never read.
    expect([...FOLDER_FILE_PROBLEMS].filter((problem) => !problems.has(problem))).toEqual([
      "UNSUPPORTED_FORMAT",
      "SUBFOLDER",
    ]);
  });

  it("lists every demo link in the frontend README", () => {
    const readme = readFileSync("README.md", "utf8");
    const links = [
      ...Object.keys(DRIVE_SAMPLE_FOLDERS).map(
        (folderId) => `https://drive.google.com/drive/folders/${folderId}`,
      ),
      "https://bit.ly/folder-pengadaan",
      "https://drive.google.com/file/d/contoh-berkas/view",
      "https://drive.google.com/drive/my-drive",
    ];
    expect(links.filter((link) => !readme.includes(`\`${link}\``))).toEqual([]);
  });

  it("treats a Form A5 with amounts sent as numbers as not read, keeping the other files", async () => {
    const complete = DRIVE_SAMPLE_FOLDERS["contoh-lengkap"];
    if (!("files" in complete)) throw new Error("Folder contoh berubah.");
    const [oe, formA5] = complete.files;
    const candidate = formA5.form_a5 as Record<string, unknown>;
    const drive = createLocalDriveFolders({
      listingDelay: 0,
      fileDelay: 0,
      folders: {
        uji: {
          name: "Uji",
          files: [
            oe,
            {
              ...formA5,
              form_a5: { ...candidate, hpb: { value: 2099221815, quote: null, page: 1 } },
            },
          ],
        },
      },
    });
    const pending = run(drive, request("https://drive.google.com/drive/folders/uji"), "uji");
    void vi.runAllTimersAsync();
    const check = await pending;
    if (check.status !== "READY") throw new Error("Folder tidak terbaca.");
    expect(check.files.map((file) => file.name)).toEqual([oe.name, formA5.name]);
    expect(check.files[1].formA5).toBeNull();
  });

  it("accepts stored bytes on a PRISM address", async () => {
    const complete = DRIVE_SAMPLE_FOLDERS["contoh-lengkap"];
    if (!("files" in complete)) throw new Error("Folder contoh berubah.");
    const drive = createLocalDriveFolders({
      listingDelay: 0,
      fileDelay: 0,
      folders: {
        uji: {
          name: "Uji",
          files: [{ ...complete.files[0], source_url: "https://api.prism.example/berkas/oe-1" }],
        },
      },
    });
    const pending = run(drive, request("https://drive.google.com/drive/folders/uji"), "uji");
    void vi.runAllTimersAsync();
    expect(await pending).toMatchObject({
      files: [{ sourceUrl: "https://api.prism.example/berkas/oe-1" }],
    });
  });

  it("refuses stored bytes on Drive", async () => {
    const complete = DRIVE_SAMPLE_FOLDERS["contoh-lengkap"];
    if (!("files" in complete)) throw new Error("Folder contoh berubah.");
    const [oe, formA5] = complete.files;
    const check = (files: SampleFile[]) => {
      const drive = createLocalDriveFolders({
        listingDelay: 0,
        fileDelay: 0,
        folders: { uji: { name: "Uji", files } },
      });
      const pending = run(drive, request("https://drive.google.com/drive/folders/uji"), "uji");
      void vi.runAllTimersAsync();
      return pending;
    };
    await expect(check([oe, formA5])).resolves.toMatchObject({ status: "READY" });
    await expect(
      check([{ ...oe, source_url: "https://drive.google.com/uc?id=drv-oe&export=download" }]),
    ).rejects.toThrow();
    await expect(
      check([{ ...formA5, source_url: "https://lh3.googleusercontent.com/d/drv-a5" }]),
    ).rejects.toThrow();
  });

  it("answers every sample folder with decimal strings and stored synthetic files", async () => {
    const decimal = /^\d+(\.\d+)?$/;
    for (const folderId of Object.keys(DRIVE_SAMPLE_FOLDERS)) {
      const { check } = await answer(`https://drive.google.com/drive/folders/${folderId}`);
      if (check.status !== "READY") continue;
      expect(new Set(check.files.map((file) => file.id)).size, folderId).toBe(check.files.length);
      for (const file of check.files) {
        if (file.sourceUrl) {
          expect(file.problem, file.name).toBeNull();
          expect(statSync(`public${file.sourceUrl}`).size, file.name).toBe(file.byteSize);
        } else expect(file.problem ?? file.role, file.name).not.toBe(null);
        if (file.sourceUrl && file.format !== "PDF") expect(file.sheets?.length).toBeGreaterThan(0);
        const values = file.formA5?.values;
        if (!values) continue;
        const { komponen_biaya: table, ...figures } = values;
        expect(
          Object.values(figures).every((value) => decimal.test(value)),
          file.name,
        ).toBe(true);
        expect(Number(figures.tkdn_barang) <= 1 && Number(figures.tkdn_jasa) <= 1).toBe(true);
        if (!table) continue;
        const { goods, services, combined, offerTotal } = table.printed;
        const amounts = [...table.goods, ...table.services, goods, services, combined]
          .flatMap((line) => [line.domestic, line.foreign, line.total])
          .concat(offerTotal);
        expect(
          amounts.every((amount) => decimal.test(amount)),
          file.name,
        ).toBe(true);
      }
    }
  });

  it("keeps the taken files of a check after a pause", async () => {
    const drive = createLocalDriveFolders({ listingDelay: 0, fileDelay: 0, takeDelay: 400 });
    const check = await checked(drive, COMPLETE);
    let taken: { batchId: string } | undefined;
    const taking = drive
      .take({ checkId: check.checkId, oeFileId: null })
      .then((result) => (taken = result));
    await vi.advanceTimersByTimeAsync(399);
    expect(taken).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    await taking;
    expect(taken?.batchId).toMatch(/\S/);
    const again = drive.take({ checkId: check.checkId, oeFileId: null });
    await vi.runAllTimersAsync();
    expect((await again).batchId).not.toBe(taken?.batchId);
  });

  it("refuses to take files of a check it does not know", async () => {
    const taking = adapter().take({ checkId: "drive-check-lain", oeFileId: null });
    const outcome = expect(taking).rejects.toThrow();
    await vi.runAllTimersAsync();
    await outcome;
  });

  it("fails the first pengambilan of the gagal-simpan sample, then keeps the files", async () => {
    const drive = createLocalDriveFolders({ listingDelay: 0, fileDelay: 0, takeDelay: 0 });
    const check = await checked(
      drive,
      "https://drive.google.com/drive/folders/contoh-gagal-simpan",
    );
    expect(check.files.length).toBeGreaterThan(0);
    const first = drive.take({ checkId: check.checkId, oeFileId: null });
    const outcome = expect(first).rejects.toThrow();
    await vi.runAllTimersAsync();
    await outcome;
    const second = drive.take({ checkId: check.checkId, oeFileId: null });
    await vi.runAllTimersAsync();
    expect((await second).batchId).toMatch(/\S/);
  });

  it("reads the stored bytes of a file from its PRISM address, named for its format", async () => {
    const bytes = new Uint8Array([37, 80, 68, 70, 45]).buffer;
    const fetch = vi.fn(async () => new Response(bytes));
    vi.stubGlobal("fetch", fetch);
    try {
      const drive = adapter();
      const file: FolderFile = {
        id: "drv-sheet",
        name: "Penawaran Lumut Samudra Catindo",
        format: "GOOGLE_SHEET",
        // Drive's size of a Google Sheet is not the size of the stored export.
        byteSize: null,
        version: "1",
        role: "VENDOR_BID",
        vendorName: "CV Lumut Samudra Catindo",
        problem: null,
        alreadyPresent: false,
        sourceUrl: "/files/Penawaran-Lumut-Samudra-Catindo.xlsx",
      };
      const sheet = await drive.source(file);
      expect(sheet).toMatchObject({ name: "Penawaran Lumut Samudra Catindo.xlsx", size: 5 });
      expect(fetch).toHaveBeenCalledWith("/files/Penawaran-Lumut-Samudra-Catindo.xlsx");
      expect(new Uint8Array(await sheet.arrayBuffer())).toEqual(new Uint8Array(bytes));
      const pdf = await drive.source({ ...file, name: "A5.PDF", format: "PDF", byteSize: 9 });
      expect(pdf).toMatchObject({ name: "A5.PDF", size: 5 });
      fetch.mockResolvedValueOnce(new Response("", { status: 404 }));
      await expect(drive.source(file)).rejects.toThrow();
      await expect(drive.source({ ...file, sourceUrl: null })).rejects.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("local Drive folder adapter, checking since a pengambilan", () => {
  const RECHECK = "https://drive.google.com/drive/folders/contoh-periksa-lagi";
  const quick = () => createLocalDriveFolders({ listingDelay: 0, fileDelay: 0, takeDelay: 0 });
  async function take(drive: ReturnType<typeof quick>, checkId: string) {
    const taking = drive.take({ checkId, oeFileId: null });
    await vi.runAllTimersAsync();
    return (await taking).batchId;
  }
  async function since(drive: ReturnType<typeof quick>, link: string, sinceTakeId: string) {
    const pending = run(drive, { procurementId: "proc", link, sinceTakeId }, "since");
    await vi.runAllTimersAsync();
    const check = await pending;
    if (check.status !== "READY") throw new Error("Folder contoh tidak terbaca.");
    return check;
  }

  it("answers only the files new or changed since the pengambilan, marked as such", async () => {
    const drive = quick();
    const first = await checked(drive, RECHECK);
    expect(first.files.map((file) => [file.name, file.change])).toEqual([
      ["OE-Perbaikan-Dermaga.xlsx", undefined],
      ["Form-A5-Karang-Bahari-Wiratama.pdf", undefined],
      ["Penawaran-Karang-Bahari-Wiratama.xlsx", undefined],
    ]);
    const batchId = await take(drive, first.checkId);
    const again = await since(drive, RECHECK, batchId);
    expect(again.checkId).not.toBe(first.checkId);
    expect(again.folder).toEqual(first.folder);
    expect(again.files.map((file) => [file.name, file.change, file.alreadyPresent])).toEqual([
      ["Penawaran-Karang-Bahari-Wiratama.xlsx", "CHANGED", true],
      ["Form-A5-Lumut-Samudra-Catindo.pdf", "NEW", false],
      ["Penawaran-Lumut-Samudra-Catindo.xlsx", "NEW", false],
    ]);
    expect(again.files[0].id).toBe(first.files[2].id);
    expect(again.files[0].version).not.toBe(first.files[2].version);
    expect(again.files[1].formA5?.values.hpb).toMatch(/^\d+(\.\d+)?$/);
  });

  it("reads only the new or changed files", async () => {
    const drive = createLocalDriveFolders({
      listingDelay: LISTING,
      fileDelay: PER_FILE,
      takeDelay: 0,
    });
    const batchId = await take(drive, (await checked(drive, RECHECK)).checkId);
    const progress = vi.fn();
    void run(drive, { procurementId: "proc", link: RECHECK, sinceTakeId: batchId }, "r", progress);
    await vi.runAllTimersAsync();
    expect(progress.mock.lastCall?.[0]).toMatchObject({ read: 3, total: 3 });
  });

  it("answers no file when nothing changed since the pengambilan", async () => {
    const drive = quick();
    const complete = await take(drive, (await checked(drive, COMPLETE)).checkId);
    expect((await since(drive, COMPLETE, complete)).files).toEqual([]);
    const first = await take(drive, (await checked(drive, RECHECK)).checkId);
    const changes = await since(drive, RECHECK, first);
    const second = await take(drive, changes.checkId);
    expect((await since(drive, RECHECK, second)).files).toEqual([]);
  });

  it("refuses a pengambilan it does not know", async () => {
    const pending = run(
      quick(),
      { procurementId: "proc", link: RECHECK, sinceTakeId: "drive-batch-lain" },
      "since",
    );
    const outcome = expect(pending).rejects.toThrow();
    await vi.runAllTimersAsync();
    await outcome;
  });

  it("shows the later folder only to the Pengadaan that took its files", async () => {
    const drive = quick();
    await take(drive, (await checked(drive, RECHECK)).checkId);
    const other = run(drive, { procurementId: "proc-lain", link: RECHECK, sinceTakeId: null }, "x");
    await vi.runAllTimersAsync();
    const check = await other;
    if (check.status !== "READY") throw new Error("Folder contoh tidak terbaca.");
    expect(check.files.map((file) => [file.name, file.alreadyPresent])).toEqual([
      ["OE-Perbaikan-Dermaga.xlsx", false],
      ["Form-A5-Karang-Bahari-Wiratama.pdf", false],
      ["Penawaran-Karang-Bahari-Wiratama.xlsx", false],
    ]);
  });
});

describe("the name a kept folder file is opened under", () => {
  it.each([
    ["Penawaran Lama.xls", "XLSX", "Penawaran Lama.xls"],
    ["OE Bermakro.XLSM", "XLSX", "OE Bermakro.XLSM"],
    ["Penawaran Lumut", "XLSX", "Penawaran Lumut.xlsx"],
    ["Form A5", "PDF", "Form A5.pdf"],
  ] as const)("%s (%s) opens as %s", (name, format, opened) => {
    expect(storedName({ name, format } as FolderFile)).toBe(opened);
  });
});
