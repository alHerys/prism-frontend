import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The proxy in front of the server cuts large request bodies, so the server runtime never sends a
 * file whole: it goes in parts as a stored upload, and every other request names it.
 */
const SENDS_PARTS = "stored-files.ts";
/** The drop area of the mock runtime; the server runtime reads a Form A5 by naming it. */
const MOCK_RUNTIME_ONLY = "a5-intelligence.ts";

const adapters = readdirSync(__dirname)
  .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
  .filter((name) => name !== SENDS_PARTS && name !== MOCK_RUNTIME_ONLY)
  .map((name) => ({ name, source: readFileSync(join(__dirname, name), "utf8") }));

describe("server-runtime adapters", () => {
  it("are found", () => {
    expect(adapters.map((a) => a.name)).toEqual(
      expect.arrayContaining(["spreadsheets.ts", "bank.ts", "documents.ts", "oe-workspace.ts"]),
    );
  });

  it.each(adapters)("$name sends no file content in a request body", ({ source }) => {
    expect(source).not.toMatch(/\bcontent:/);
    expect(source).not.toMatch(/\bbtoa\(|\bbase64\(/);
    expect(source).not.toMatch(/application\/(pdf|octet-stream)"/);
    expect(source).not.toMatch(/\bbody:\s*(bytes|file|[\w.]*\.slice\(|[\w.]*arrayBuffer\()/);
  });
});
