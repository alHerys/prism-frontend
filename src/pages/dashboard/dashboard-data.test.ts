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
  it("puts the most recently touched first with its vendors, documents and stage", () => {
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
        { procurementId: "p1", module: "HEA" },
      ] as unknown as ProcurementData["snapshots"],
      events: [
        {
          id: "e1",
          procurementId: "p1",
          createdAt: "2026-11-05T00:00:00.000Z",
          module: "PROCUREMENT",
          type: "UPLOADED",
          summary: "Form-A5.pdf selesai dibaca",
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
      stage: "hea",
      stageLabel: "Evaluasi",
      lastActivity: "2026-11-05T00:00:00.000Z",
    });
    expect(recent[1]).toMatchObject({ documents: 0, stage: "ringkasan" });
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
          },
          {
            id: "e2",
            createdAt: "2026-11-04T00:00:00.000Z",
            module: "BANK",
            type: "PUBLISHED",
            summary: "Referensi dipublikasikan",
          },
        ],
      },
      5,
    );
    expect(rows.map(({ to, file, procurement }) => ({ to, file, procurement }))).toEqual([
      {
        to: "/pengadaan/p1?tab=riwayat",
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
