import { describe, expect, it } from "vitest";
import { sheetItem, unreadableLeft } from "./drive-batch";
import type { DriveBatch, DriveBatchItem } from "./drive-batch";
import type { FolderFile } from "./folder";

function file(id: string, notRead = false): FolderFile {
  return {
    id,
    name: `${id}.xlsx`,
    format: "XLSX",
    byteSize: 100,
    version: "1",
    role: "OE",
    vendorName: null,
    problem: null,
    alreadyPresent: false,
    sourceUrl: `/files/${id}`,
    ...(notRead ? { notRead: true as const } : {}),
  };
}
const batch = (...items: DriveBatchItem[]): DriveBatch => ({
  id: "b",
  procurementId: "p",
  folder: { id: "f", name: "Folder" } as DriveBatch["folder"],
  items,
});

describe("unreadableLeft: the Selesai dialog of a Drive review", () => {
  it("names the documents left when none of them could be read", () => {
    const failed = sheetItem("OE", file("oe", true));
    const done = sheetItem("OFFER", file("offer"), "CV A", { phase: "confirmed" });
    expect(unreadableLeft(batch(failed, done)).map((item) => item.file.name)).toEqual(["oe.xlsx"]);
  });

  it("is empty while a document left can still be reviewed", () => {
    const failed = sheetItem("OE", file("oe", true));
    const waiting = sheetItem("OFFER", file("offer"), "CV A");
    expect(unreadableLeft(batch(failed, waiting))).toEqual([]);
  });

  it("is empty when nothing is left", () => {
    expect(
      unreadableLeft(batch(sheetItem("OE", file("oe"), undefined, { phase: "confirmed" }))),
    ).toEqual([]);
  });
});
