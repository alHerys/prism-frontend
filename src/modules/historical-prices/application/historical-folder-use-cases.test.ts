import { describe, expect, it, vi } from "vitest";
import type { DriveFile } from "../../../shared/kernel/drive-folder";
import { DomainError } from "../../../shared/kernel/validation";
import type { DocumentRecord } from "../../documents/domain/models";
import type { HistoricalFolderCheck } from "../domain/historical-folder";
import { historicalFolderPreview } from "../domain/historical-folder";
import { createHistoricalFolderUseCases } from "./historical-folder-use-cases";
import type { HistoricalDrivePort } from "./ports";

const LINK = "https://drive.google.com/drive/folders/arsip";

const file = (name: string, extra: Partial<DriveFile> = {}): DriveFile => ({
  id: `drv-${name}`,
  name,
  format: "XLSX",
  byteSize: 9000,
  version: "1",
  role: "OE",
  vendorName: null,
  problem: null,
  alreadyPresent: false,
  sourceUrl: `/files/${name}`,
  ...extra,
});

const FILES = [
  file("OE-2023.xlsx"),
  file("OE 2022", { format: "GOOGLE_SHEET" }),
  file("OE-2025.xlsx", { alreadyPresent: true }),
  file("Form-A5.pdf", { format: "PDF", role: "FORM_A5" }),
  file("Notulen.docx", { format: "OTHER", role: "OTHER", problem: "UNSUPPORTED_FORMAT" }),
  file("OE scan.pdf", { format: "PDF" }),
];

const ready = (files = FILES): HistoricalFolderCheck => ({
  status: "READY",
  checkId: "check-1",
  folder: { id: "arsip", name: "Arsip OE", url: LINK },
  files,
});

/** A Drive port whose check and take answer when the test says so. */
function fakeDrive() {
  let answerCheck: (check: HistoricalFolderCheck) => void = () => undefined;
  let failCheck: (error: Error) => void = () => undefined;
  let progress: ((p: { read: number; total: number }) => void) | undefined;
  const drive = {
    check: vi.fn(
      (_link: string, _id: string, onProgress?: (p: { read: number; total: number }) => void) =>
        new Promise<HistoricalFolderCheck>((resolve, reject) => {
          progress = onProgress;
          answerCheck = resolve;
          failCheck = reject;
        }),
    ),
    cancel: vi.fn(() => failCheck(new Error("Pemeriksaan dibatalkan."))),
    take: vi.fn(async (): Promise<DocumentRecord[]> => []),
  } satisfies HistoricalDrivePort;
  return {
    drive,
    answer: (check: HistoricalFolderCheck) => answerCheck(check),
    progress: (read: number, total: number) => progress?.({ read, total }),
  };
}

async function checked(files = FILES) {
  const fake = fakeDrive();
  const folder = createHistoricalFolderUseCases(fake.drive);
  folder.edit(LINK);
  const pending = folder.check();
  fake.answer(ready(files));
  await pending;
  return { ...fake, folder };
}

describe("Drive folder of OE Historis", () => {
  it("lists each XLSX or Google Sheet taken as an OE, and the rest as Tidak dipakai", async () => {
    const { folder, drive } = await checked();
    expect(drive.check).toHaveBeenCalledWith(LINK, expect.any(String), expect.any(Function));
    const state = folder.getSnapshot();
    if (state.phase !== "ready") throw new Error("Folder belum terbaca.");
    const preview = historicalFolderPreview(state.check.files);
    expect(preview.oes.map((f) => f.name)).toEqual(["OE-2023.xlsx", "OE 2022", "OE-2025.xlsx"]);
    expect(preview.unused.map(({ file, reason }) => [file.name, reason])).toEqual([
      ["Form-A5.pdf", "NOT_INPUT"],
      ["Notulen.docx", "UNSUPPORTED_FORMAT"],
      ["OE scan.pdf", "UNSUPPORTED_FORMAT"],
    ]);
  });

  it("shows an OE already in Bank Data OE and leaves it out of the pengambilan", async () => {
    const { folder } = await checked();
    const state = folder.getSnapshot();
    if (state.phase !== "ready") throw new Error("Folder belum terbaca.");
    const { oes, taken } = historicalFolderPreview(state.check.files);
    expect(oes.find((f) => f.alreadyPresent)?.name).toBe("OE-2025.xlsx");
    expect(taken.map((f) => f.name)).toEqual(["OE-2023.xlsx", "OE 2022"]);
  });

  it("shows the progress, and Batal stops the check with the link kept and no error", async () => {
    const fake = fakeDrive();
    const folder = createHistoricalFolderUseCases(fake.drive);
    folder.edit(LINK);
    const pending = folder.check();
    expect(folder.getSnapshot()).toEqual({ link: LINK, phase: "checking" });
    fake.progress(2, 6);
    expect(folder.getSnapshot()).toMatchObject({ progress: { read: 2, total: 6 } });
    folder.edit("https://lain");
    expect(folder.getSnapshot().link).toBe(LINK);
    folder.cancel();
    await pending;
    expect(fake.drive.cancel).toHaveBeenCalledOnce();
    expect(folder.getSnapshot()).toEqual({ link: LINK, phase: "idle" });
  });

  it("ignores the answer of a cancelled check when a new one runs", async () => {
    const fake = fakeDrive();
    const folder = createHistoricalFolderUseCases(fake.drive);
    folder.edit(LINK);
    const first = folder.check();
    folder.cancel();
    await first;
    const second = folder.check();
    fake.answer({ status: "FAILED", errorCode: "FOLDER_TRASHED" });
    await second;
    expect(folder.getSnapshot()).toEqual({ link: LINK, phase: "failed", error: "FOLDER_TRASHED" });
    folder.edit(`${LINK}x`);
    expect(folder.getSnapshot()).toEqual({ link: `${LINK}x`, phase: "idle" });
  });

  it("takes every OE not yet in Bank Data OE and forgets the link", async () => {
    const { folder, drive } = await checked();
    const drafts = [{ id: "doc-1" }, { id: "doc-2" }] as DocumentRecord[];
    drive.take.mockResolvedValueOnce(drafts);
    const taking = folder.take();
    expect(folder.getSnapshot()).toMatchObject({ phase: "ready", taking: true });
    folder.reset();
    expect(folder.getSnapshot().phase).toBe("ready");
    expect(await taking).toBe(drafts);
    expect(drive.take).toHaveBeenCalledWith("check-1");
    expect(folder.getSnapshot()).toEqual({ link: "", phase: "idle" });
  });

  it("keeps nothing when the pengambilan fails, and offers to try again with the reason", async () => {
    const { folder, drive } = await checked();
    drive.take.mockRejectedValueOnce(new DomainError("INVALID_FILE", "Berkas bukan OE."));
    expect(await folder.take()).toBeUndefined();
    expect(folder.getSnapshot()).toMatchObject({
      phase: "ready",
      link: LINK,
      takeFailed: "Berkas bukan OE.",
    });
    drive.take.mockRejectedValueOnce(new Error("network"));
    await folder.take();
    expect(folder.getSnapshot()).toMatchObject({ takeFailed: "Berkas belum tersimpan." });
  });

  it("reads the folder again when an OE entered Bank Data OE after the check", async () => {
    const { folder, drive, answer } = await checked();
    drive.take.mockRejectedValueOnce(new DomainError("DUPLICATE", "Sudah ada di Bank Data OE."));
    const taking = folder.take();
    await vi.waitFor(() => expect(drive.check).toHaveBeenCalledTimes(2));
    expect(folder.getSnapshot()).toMatchObject({ phase: "checking", link: LINK });
    answer(
      ready(FILES.map((f) => (f.name === "OE-2023.xlsx" ? { ...f, alreadyPresent: true } : f))),
    );
    expect(await taking).toBeUndefined();
    const state = folder.getSnapshot();
    if (state.phase !== "ready") throw new Error("Folder belum terbaca.");
    expect(historicalFolderPreview(state.check.files).taken.map((f) => f.name)).toEqual([
      "OE 2022",
    ]);
  });

  it("takes nothing when every OE is already in Bank Data OE", async () => {
    const { folder, drive } = await checked([file("OE-2025.xlsx", { alreadyPresent: true })]);
    expect(await folder.take()).toBeUndefined();
    expect(drive.take).not.toHaveBeenCalled();
  });

  it("answers an interrupted check as CHECK_INTERRUPTED, and reset empties the dialog", async () => {
    const fake = fakeDrive();
    fake.drive.check.mockRejectedValueOnce(new Error("unreadable"));
    const folder = createHistoricalFolderUseCases(fake.drive);
    folder.edit(LINK);
    await folder.check();
    expect(folder.getSnapshot()).toMatchObject({ phase: "failed", error: "CHECK_INTERRUPTED" });
    folder.reset();
    expect(folder.getSnapshot()).toEqual({ link: "", phase: "idle" });
  });
});
