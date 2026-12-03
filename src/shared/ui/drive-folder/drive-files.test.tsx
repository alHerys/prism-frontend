import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { DriveFile, FolderFileFormat } from "../../kernel/drive-folder";
import { UnusedFiles } from "./drive-files";

afterEach(cleanup);

const tooLarge = (id: string, name: string, format: FolderFileFormat): DriveFile => ({
  id,
  name,
  format,
  byteSize: null,
  version: "1",
  role: "OTHER",
  vendorName: null,
  problem: "TOO_LARGE",
  alreadyPresent: false,
  sourceUrl: null,
});

it("says how large a file may be by its kind: a PDF 10 MiB, a workbook 50 MiB", () => {
  const files = [
    tooLarge("a", "Form A5 Besar.pdf", "PDF"),
    tooLarge("b", "OE Besar.xlsx", "XLSX"),
    tooLarge("c", "Rekap Besar", "GOOGLE_SHEET"),
  ];
  render(<UnusedFiles files={files.map((file) => ({ file, reason: "TOO_LARGE" }))} open />);

  const reasons = screen.getAllByRole("listitem").map((item) => item.textContent);
  expect(reasons).toEqual([
    expect.stringMatching(/Form A5 Besar\.pdf.*Lebih dari 10 MiB$/),
    expect.stringMatching(/OE Besar\.xlsx.*Lebih dari 50 MiB$/),
    expect.stringMatching(/Rekap Besar.*Lebih dari 50 MiB$/),
  ]);
});
