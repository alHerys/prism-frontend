// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { ProcurementData } from "../../modules/procurement/application/queries";
import type { DocumentRecord } from "../../modules/documents/domain/models";
import {
  activityFile,
  activityRows,
  documentSummary,
  greetingFor,
  hourIn,
  pendingWork,
  recentProcurements,
  vendorInitials,
} from "./dashboard-data";

const document = (patch: Partial<DocumentRecord>): DocumentRecord => ({
  id: "d",
  procurementId: "p1",
  sourceId: "s",
  name: "Berkas",
  kind: "FORM_A5",
  uploadedAt: "2026-11-01T00:00:00.000Z",
  revision: 1,
  status: "REVIEW_REQUIRED",
  warnings: [],
  acknowledged: false,
  sources: [],
  groups: [],
  pairs: [],
  published: false,
  ...patch,
});

const procurement = (id: string, createdAt: string) => ({
  id,
  name: `Pengadaan ${id}`,
  number: `PRC-${id}`,
  functionName: "Sepinggan Group",
  category: "Jasa" as const,
  createdAt,
  preferenceRevision: 0,
  preferenceConfirmed: false,
});

describe("greeting", () => {
  it("follows the time of day", () => {
    expect([3, 4, 10, 11, 14, 15, 17, 18, 23].map(greetingFor)).toEqual([
      "Selamat malam",
      "Selamat pagi",
      "Selamat pagi",
      "Selamat siang",
      "Selamat siang",
      "Selamat sore",
      "Selamat sore",
      "Selamat malam",
      "Selamat malam",
    ]);
  });

  it("reads the hour in the Evaluator's time zone", () => {
    const now = new Date("2026-11-16T01:30:00.000Z");
    expect(hourIn(now, "Asia/Jakarta")).toBe(8);
    expect(hourIn(now, "Asia/Makassar")).toBe(9);
    expect(hourIn(new Date("2026-11-16T17:00:00.000Z"), "Asia/Jakarta")).toBe(0);
  });
});

describe("documents", () => {
  it("counts only active Pengadaan documents, by type", () => {
    const summary = documentSummary([
      document({ id: "a", status: "CONFIRMED" }),
      document({ id: "b" }),
      document({ id: "c", kind: "OE", status: "CONFIRMED" }),
      document({ id: "old", supersededBy: "a" }),
      document({ id: "gone", kind: "OFFER", removedAt: "2026-11-02T00:00:00.000Z" }),
      document({ id: "bank", kind: "HISTORICAL_OE" }),
    ]);
    expect(summary).toEqual({
      confirmed: 2,
      review: 1,
      kinds: [
        { kind: "FORM_A5", label: "Form A5", confirmed: 1, total: 2 },
        { kind: "OE", label: "OE", confirmed: 1, total: 1 },
        { kind: "OFFER", label: "Penawaran", confirmed: 0, total: 0 },
      ],
    });
  });
});

describe("recent Pengadaan", () => {
  it("puts the most recently touched first with its vendors, documents and Tahap Kerja", () => {
    const state: ProcurementData = {
      procurements: [
        procurement("p1", "2026-11-01T00:00:00.000Z"),
        procurement("p2", "2026-11-03T00:00:00.000Z"),
        procurement("p3", "2026-11-02T00:00:00.000Z"),
      ],
      vendors: [
        { id: "v1", procurementId: "p1", name: "PT Lumut Samudra" },
        { id: "v2", procurementId: "p1", name: "CV Karang Bahari" },
      ],
      documents: [
        document({ id: "a", procurementId: "p1", status: "CONFIRMED" }),
        document({ id: "b", procurementId: "p1" }),
      ],
      snapshots: [
        {
          procurementId: "p1",
          module: "HEA",
          status: "COMPLETE",
          createdAt: "2026-11-04T00:00:00.000Z",
        },
      ] as unknown as ProcurementData["snapshots"],
      events: [
        {
          id: "e1",
          procurementId: "p1",
          createdAt: "2026-11-05T00:00:00.000Z",
          module: "PROCUREMENT",
          type: "UPLOADED",
          summary: "Form-A5.pdf selesai dibaca",
          actor: null,
        },
      ],
    };
    const recent = recentProcurements(state, 2);
    expect(recent.map((item) => item.id)).toEqual(["p1", "p2"]);
    expect(recent[0]).toMatchObject({
      vendors: ["PT Lumut Samudra", "CV Karang Bahari"],
      documents: 2,
      confirmed: 1,
      review: 1,
      lastActivity: "2026-11-05T00:00:00.000Z",
    });
    expect(recent[0].stages.documents).toMatchObject({
      status: "pending",
      note: "1 dari 2 perlu diperiksa",
    });
    expect(recent[0].stages.hea).toEqual({ status: "done", note: "Hasil lengkap" });
    expect(recent[1]).toMatchObject({ documents: 0 });
    expect(recent[1].stages.documents).toMatchObject({ status: "todo", note: "Belum ada dokumen" });
    expect(recent[1].stages.hea).toEqual({ status: "locked", note: "Butuh Form A5 terkonfirmasi" });
  });
});

describe("activity", () => {
  it("names the file type and links to the Pengadaan history", () => {
    expect(activityFile("Form-A5.pdf selesai dibaca")).toBe("pdf");
    expect(activityFile("OE.xlsx selesai dibaca")).toBe("xls");
    expect(activityFile("Pengadaan dibuat")).toBeUndefined();
    const rows = activityRows(
      {
        procurements: [procurement("p1", "2026-11-01T00:00:00.000Z")],
        vendors: [],
        documents: [],
        snapshots: [],
        events: [
          {
            id: "e1",
            procurementId: "p1",
            createdAt: "2026-11-05T00:00:00.000Z",
            module: "PROCUREMENT",
            type: "UPLOADED",
            summary: "OE.xlsx selesai dibaca",
            actor: null,
          },
          {
            id: "e2",
            createdAt: "2026-11-04T00:00:00.000Z",
            module: "BANK",
            type: "PUBLISHED",
            summary: "Referensi dipublikasikan",
            actor: null,
          },
        ],
      },
      5,
    );
    expect(rows.map(({ to, file, procurement }) => ({ to, file, procurement }))).toEqual([
      {
        to: "/pengadaan/p1",
        file: "xls",
        procurement: { name: "Pengadaan p1", functionName: "Sepinggan Group" },
      },
      { to: "/riwayat", file: undefined, procurement: undefined },
    ]);
  });
});

it("shows Vendor initials without the legal form", () => {
  expect(vendorInitials("PT Lumut Samudra Catindo")).toBe("LS");
  expect(vendorInitials("CV. karang")).toBe("K");
  expect(vendorInitials("  ")).toBe("?");
});

describe("pending work", () => {
  const state: ProcurementData = {
    procurements: [
      procurement("empty", "2026-11-01T00:00:00.000Z"),
      procurement("busy", "2026-11-02T00:00:00.000Z"),
      procurement("ready", "2026-11-03T00:00:00.000Z"),
      procurement("done", "2026-11-04T00:00:00.000Z"),
    ],
    vendors: [
      { id: "b1", procurementId: "busy", name: "PT Lumut Samudra" },
      { id: "b2", procurementId: "busy", name: "CV Karang Bahari" },
      { id: "r1", procurementId: "ready", name: "PT Arus Elektrindo" },
      { id: "d1", procurementId: "done", name: "PT Daya Lentera" },
    ],
    documents: [
      document({ id: "b-oe", procurementId: "busy", kind: "OE", name: "OE.xlsx" }),
      document({ id: "b-a5", procurementId: "busy", vendorId: "b1", name: "A5.pdf" }),
      document({
        id: "b-offer",
        procurementId: "busy",
        vendorId: "b1",
        kind: "OFFER",
        status: "CONFIRMED",
      }),
      document({ id: "b-old", procurementId: "busy", vendorId: "b2", supersededBy: "x" }),
      document({ id: "bank", procurementId: "busy", kind: "HISTORICAL_OE" }),
      ...(["ready", "done"] as const).flatMap((id) => [
        document({ id: `${id}-oe`, procurementId: id, kind: "OE", status: "CONFIRMED" }),
        document({ id: `${id}-a5`, procurementId: id, vendorId: id[0] + "1", status: "CONFIRMED" }),
        document({
          id: `${id}-offer`,
          procurementId: id,
          vendorId: id[0] + "1",
          kind: "OFFER",
          status: "CONFIRMED",
        }),
      ]),
    ],
    snapshots: [
      {
        procurementId: "done",
        module: "HEA",
        status: "PARTIAL",
        createdAt: "2026-11-05T00:00:00.000Z",
      },
    ] as unknown as ProcurementData["snapshots"],
    events: [],
  };

  it("lists each Pengadaan with unfinished work, the busiest first", () => {
    const work = pendingWork(state);
    expect(work.total).toBe(6);
    expect(work.procurements.map((item) => item.id)).toEqual(["busy", "empty", "ready"]);
  });

  it("says what a Pengadaan lacks and where each piece of work is done", () => {
    const [busy, empty, ready] = pendingWork(state).procurements;
    expect(busy).toMatchObject({
      name: "Pengadaan busy",
      number: "PRC-busy",
      to: "/pengadaan/busy",
    });
    expect(busy.chips).toEqual([
      { text: "2 dokumen direview", tone: "pending" },
      { text: "1 Vendor belum lengkap", tone: "error" },
    ]);
    expect(busy.tasks).toEqual([
      {
        key: "review-b-oe",
        title: "OE.xlsx",
        tags: ["OE"],
        tone: "pending",
        action: "Review",
        to: "/pengadaan/busy/review/b-oe",
      },
      {
        key: "review-b-a5",
        title: "A5.pdf",
        tags: ["Form A5"],
        tone: "pending",
        action: "Review",
        to: "/pengadaan/busy/review/b-a5",
      },
      {
        key: "vendor-b2",
        title: "CV Karang Bahari",
        tags: ["Form A5", "Rincian Penawaran"],
        tone: "error",
        action: "Lengkapi",
        to: "/pengadaan/busy/vendor/b2",
      },
    ]);
    expect(empty.chips).toEqual([
      { text: "Belum ada Vendor", tone: "error" },
      { text: "Belum ada OE", tone: "error" },
    ]);
    expect(empty.tasks.map(({ title, action, to }) => ({ title, action, to }))).toEqual([
      { title: "Vendor", action: "Tambah vendor", to: "/pengadaan/empty" },
      { title: "OE", action: "Unggah OE", to: "/pengadaan/empty" },
    ]);
    expect(ready.chips).toEqual([{ text: "Siap dievaluasi", tone: "confirmed" }]);
    expect(ready.tasks).toEqual([
      {
        key: "evaluate-ready",
        title: "HEA",
        tags: [],
        tone: "confirmed",
        action: "Evaluasi",
        to: "/pengadaan/ready?tab=hea",
      },
    ]);
  });

  it("is empty when nothing is left to do", () => {
    expect(pendingWork({ ...state, procurements: [state.procurements[3]] })).toEqual({
      total: 0,
      procurements: [],
    });
  });

  it("lists documents taken from a Folder Pengadaan and not yet finished as Draft", () => {
    const work = pendingWork(state, {
      driveDrafts: [
        {
          procurementId: "empty",
          batchId: "batch-1",
          itemId: "drv-oe",
          name: "OE.xlsx",
          kind: "OE",
          failed: false,
        },
        {
          procurementId: "empty",
          batchId: "batch-1",
          itemId: "drv-a5",
          name: "Form A5.pdf",
          kind: "FORM_A5",
          failed: false,
        },
        {
          procurementId: "done",
          batchId: "batch-2",
          itemId: "rp",
          name: "RP.xlsx",
          kind: "OFFER",
          failed: false,
        },
      ],
    });
    const empty = work.procurements.find((item) => item.id === "empty")!;
    expect(empty.chips).toEqual([
      { text: "2 dokumen direview", tone: "pending" },
      { text: "Belum ada Vendor", tone: "error" },
    ]);
    expect(empty.tasks.slice(0, 2)).toEqual([
      {
        key: "drive-batch-1-drv-oe",
        title: "OE.xlsx",
        tags: ["OE"],
        tone: "pending",
        action: "Review",
        to: "/pengadaan/empty/impor-drive/batch-1?dokumen=drv-oe",
      },
      {
        key: "drive-batch-1-drv-a5",
        title: "Form A5.pdf",
        tags: ["Form A5"],
        tone: "pending",
        action: "Review",
        to: "/pengadaan/empty/impor-drive/batch-1?dokumen=drv-a5",
      },
    ]);
    expect(work.procurements.find((item) => item.id === "done")?.tasks).toEqual([
      expect.objectContaining({ title: "RP.xlsx", tags: ["Rincian Penawaran"], action: "Review" }),
    ]);
  });

  it("counts a Drive document waiting for review as the document its Vendor has", () => {
    const busy = pendingWork(state, {
      driveDrafts: [
        {
          procurementId: "busy",
          batchId: "batch-1",
          itemId: "rp-karang",
          name: "RP Karang.xlsx",
          kind: "OFFER",
          vendorName: "cv karang bahari",
          failed: false,
        },
      ],
    }).procurements.find((item) => item.id === "busy")!;
    expect(busy.tasks.find((task) => task.key === "vendor-b2")?.tags).toEqual(["Form A5"]);
    expect(busy.tasks.some((task) => task.key === "drive-batch-1-rp-karang")).toBe(true);
  });
});
