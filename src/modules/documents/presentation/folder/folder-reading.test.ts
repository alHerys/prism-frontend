import { describe, expect, it } from "vitest";
import { fileOutcome, fileSteps, timeLeftOfFolder } from "./folder-reading";

describe("the steps of a chosen file", () => {
  it("shows a workbook's four steps, the table part by part", () => {
    const steps = fileSteps("XLSX", {
      id: "f",
      name: "OE.xlsx",
      state: "READING",
      step: "READ",
      done: 2,
      parts: 3,
      seconds: 20,
    });
    expect(steps).toEqual([
      { label: "Berkas diterima", state: "DONE" },
      { label: "Membaca isi sheet", state: "DONE" },
      { label: "Mengenali susunan tabel (bagian 2 dari 3)", state: "NOW" },
      { label: "Memeriksa hitungan", state: "TODO" },
    ]);
  });

  it("shows a PDF's two steps", () => {
    expect(fileSteps("PDF", { id: "f", name: "A5.pdf", state: "READING", step: null })).toEqual([
      { label: "Berkas diterima", state: "NOW" },
      { label: "Memeriksa berkas", state: "TODO" },
    ]);
    expect(
      fileSteps("PDF", { id: "f", name: "A5.pdf", state: "READING", step: "CHECK" }).map(
        (step) => step.state,
      ),
    ).toEqual(["DONE", "NOW"]);
  });
});

describe("what a read file turned out to be", () => {
  it("names its kind, or says it is not used or could not be read", () => {
    expect(fileOutcome({ role: "VENDOR_BID", problem: null })).toEqual({
      label: "Rincian Penawaran",
      failed: false,
    });
    expect(fileOutcome({ role: "OTHER", problem: "NOT_INPUT" })).toEqual({
      label: "Tidak dipakai",
      failed: false,
    });
    expect(fileOutcome({ role: "OE", problem: "DUPLICATE" }).label).toBe("Tidak dipakai");
    expect(fileOutcome({ role: "OE", problem: null, notRead: true })).toEqual({
      label: "Berkas belum bisa dibaca.",
      failed: true,
    });
    expect(fileOutcome({ role: "FORM_A5", problem: "NOT_DOWNLOADABLE" }).failed).toBe(true);
  });
});

describe("the time left of a folder", () => {
  it("goes by the files read so far, then by the reader's estimate", () => {
    expect(timeLeftOfFolder({ read: 2, total: 6 }, 20)).toBe("sekitar 40 detik lagi");
    expect(
      timeLeftOfFolder(
        {
          read: 0,
          total: 1,
          files: [
            {
              id: "f",
              name: "OE.xlsx",
              state: "READING",
              step: "OPEN",
              done: 0,
              parts: 1,
              seconds: 30,
            },
          ],
        },
        10,
      ),
    ).toBe("sekitar 20 detik lagi");
    expect(timeLeftOfFolder({ read: 0, total: 3 }, 5)).toBeUndefined();
  });
});
