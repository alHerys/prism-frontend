import { describe, expect, it, vi } from "vitest";
import { createFolderIntakeUseCases } from "./folder-use-cases";
import { createFolderCheckStore } from "../../../infrastructure/local/documents/folder-check-store";
import type { DriveFolderPort, FolderCheckRequest } from "./folder-ports";
import type { FolderCheck, FolderCheckProgress, ReadyFolderCheck } from "../domain/folder";

const LINK = "https://drive.google.com/drive/folders/contoh";
const ready = (patch: Partial<ReadyFolderCheck> = {}): ReadyFolderCheck => ({
  status: "READY",
  checkId: "check-1",
  folder: { id: "contoh", name: "Pengadaan Contoh", url: LINK },
  usedBy: [],
  files: [
    {
      id: "file-1",
      name: "OE.xlsx",
      format: "XLSX",
      byteSize: 1000,
      version: "1",
      role: "OE",
      vendorName: null,
      problem: null,
      alreadyPresent: false,
      sourceUrl: "/files/OE.xlsx",
      sheets: ["Rincian OE"],
    },
  ],
  ...patch,
});

function setup() {
  const store = createFolderCheckStore();
  const calls: {
    request: FolderCheckRequest;
    requestId: string;
    progress?: (progress: FolderCheckProgress) => void;
    resolve: (check: FolderCheck) => void;
    reject: (error: Error) => void;
  }[] = [];
  const drive: DriveFolderPort = {
    check: vi.fn(
      (request, requestId, progress) =>
        new Promise<FolderCheck>((resolve, reject) => {
          calls.push({ request, requestId, progress, resolve, reject });
        }),
    ),
    cancel: vi.fn(),
  };
  const commands = createFolderIntakeUseCases({ store, drive });
  const state = (procurementId = "proc") =>
    store.getSnapshot().checks.find((check) => check.procurementId === procurementId);
  return { store, drive, calls, commands, state };
}

describe("checking a Folder Pengadaan", () => {
  it("opens the preview of a folder that was read, keeping the link", async () => {
    const s = setup();
    s.commands.edit("proc", `  ${LINK}  `);
    const checking = s.commands.check("proc");
    expect(s.state()).toMatchObject({ phase: "checking", link: `  ${LINK}  ` });
    expect(s.calls[0].request).toEqual({ procurementId: "proc", link: LINK, sinceTakeId: null });
    s.calls[0].resolve(ready());
    await checking;
    expect(s.state()).toEqual({
      procurementId: "proc",
      link: `  ${LINK}  `,
      phase: "ready",
      check: ready(),
    });
  });

  it("shows how many files were read once the count is known", () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    void s.commands.check("proc");
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "checking" });
    s.calls[0].progress?.({ read: 3, total: 12 });
    expect(s.state()).toMatchObject({ phase: "checking", progress: { read: 3, total: 12 } });
  });

  it.each([
    "NOT_A_DRIVE_LINK",
    "FILE_NOT_FOLDER",
    "NO_FOLDER_IN_LINK",
    "FOLDER_NOT_ACCESSIBLE",
    "FOLDER_TRASHED",
    "CONTENT_NOT_LISTABLE",
    "ADMIN_RESTRICTED",
    "FOLDER_EMPTY",
    "DRIVE_BUSY",
    "CHECK_INTERRUPTED",
  ] as const)("keeps the link and reports %s", async (errorCode) => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    s.calls[0].resolve({ status: "FAILED", errorCode });
    await checking;
    expect(s.state()).toEqual({
      procurementId: "proc",
      link: LINK,
      phase: "failed",
      error: errorCode,
    });
  });

  it("cancels a running check without an error and ignores its late answer", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    s.calls[0].progress?.({ read: 2, total: 5 });
    s.commands.cancel("proc");
    expect(s.drive.cancel).toHaveBeenCalledWith(s.calls[0].requestId);
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "idle" });
    s.calls[0].progress?.({ read: 3, total: 5 });
    s.calls[0].resolve(ready());
    await checking;
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "idle" });
  });

  it("lets a new check replace a cancelled one", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const first = s.commands.check("proc");
    s.commands.cancel("proc");
    const second = s.commands.check("proc");
    expect(s.calls[1].requestId).not.toBe(s.calls[0].requestId);
    s.calls[0].reject(new Error("Dibatalkan"));
    await first;
    expect(s.state()).toMatchObject({ phase: "checking" });
    s.calls[1].resolve({ status: "FAILED", errorCode: "FOLDER_TRASHED" });
    await second;
    expect(s.state()).toMatchObject({ phase: "failed", error: "FOLDER_TRASHED" });
  });

  it("does not check without a link", async () => {
    const s = setup();
    await s.commands.check("proc");
    s.commands.edit("proc", "   ");
    await s.commands.check("proc");
    expect(s.drive.check).not.toHaveBeenCalled();
    expect(s.state()).toEqual({ procurementId: "proc", link: "   ", phase: "idle" });
  });

  it("warns before using a folder another Pengadaan uses", async () => {
    const s = setup();
    const used = ready({ usedBy: [{ procurementId: "proc-lain", name: "Perbaikan Dermaga" }] });
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    s.calls[0].resolve(used);
    await checking;
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "in-use", check: used });
    s.commands.keep("proc");
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "ready", check: used });
  });

  it("drops a folder another Pengadaan uses on Batal, keeping the link", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    s.calls[0].resolve(ready({ usedBy: [{ procurementId: "proc-lain", name: "Dermaga" }] }));
    await checking;
    s.commands.discard("proc");
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "idle" });
  });

  it("does not warn about the Pengadaan being checked", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    s.calls[0].resolve(ready({ usedBy: [{ procurementId: "proc", name: "Pengadaan ini" }] }));
    await checking;
    expect(s.state()).toMatchObject({ phase: "ready", check: { usedBy: [] } });
  });

  it("drops the result when the preview closes", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    s.calls[0].resolve(ready());
    await checking;
    s.commands.discard("proc");
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "idle" });
  });

  it("reports a lost connection or an unreadable answer as an interrupted check", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    s.calls[0].reject(new Error("Failed to fetch"));
    await checking;
    expect(s.state()).toEqual({
      procurementId: "proc",
      link: LINK,
      phase: "failed",
      error: "CHECK_INTERRUPTED",
    });
  });

  it("checks the same link again after a failure, for each Pengadaan on its own", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    s.commands.edit("proc-lain", "folder lain");
    const first = s.commands.check("proc");
    s.calls[0].resolve({ status: "FAILED", errorCode: "DRIVE_BUSY" });
    await first;
    const retry = s.commands.check("proc");
    expect(s.calls[1].request.link).toBe(LINK);
    s.calls[1].resolve(ready());
    await retry;
    expect(s.state()).toMatchObject({ phase: "ready" });
    expect(s.state("proc-lain")).toEqual({
      procurementId: "proc-lain",
      link: "folder lain",
      phase: "idle",
    });
  });

  it("drops the error once the link changes", async () => {
    const s = setup();
    s.commands.edit("proc", "folder pengadaan");
    const checking = s.commands.check("proc");
    s.calls[0].resolve({ status: "FAILED", errorCode: "NOT_A_DRIVE_LINK" });
    await checking;
    s.commands.edit("proc", LINK);
    expect(s.state()).toEqual({ procurementId: "proc", link: LINK, phase: "idle" });
  });

  it("keeps the checked link while the check runs", async () => {
    const s = setup();
    s.commands.edit("proc", LINK);
    const checking = s.commands.check("proc");
    s.commands.edit("proc", "lain");
    expect(s.state()).toMatchObject({ phase: "checking", link: LINK });
    s.calls[0].resolve(ready());
    await checking;
    expect(s.state()).toMatchObject({ phase: "ready", link: LINK });
  });
});
