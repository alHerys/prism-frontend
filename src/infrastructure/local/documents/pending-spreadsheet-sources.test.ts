// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createPendingSpreadsheetSources } from "./pending-spreadsheet-sources";

it("keeps prepared sources instance-local and allocates identities only after successful parsing", async () => {
  const parse = vi.fn(async () => []);
  const profile = {
    prefix: "oe-source-",
    invalidFile: "invalid",
    sizeMismatch: "size",
    progress: "reading",
    parse,
  };
  const first = createPendingSpreadsheetSources(profile);
  const second = createPendingSpreadsheetSources(profile);
  const progress = vi.fn();
  const file = {
    name: "input.xlsx",
    size: 3,
    arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
  };
  await expect(first.prepare({ ...file, size: 4 }, progress)).rejects.toThrow("size");
  expect(parse).not.toHaveBeenCalled();
  parse.mockRejectedValueOnce(new Error("parser failure"));
  await expect(first.prepare(file, progress)).rejects.toThrow("parser failure");
  const prepared = await first.prepare(file, progress);
  expect(prepared.id).toBe("oe-source-1");
  expect(first.get(prepared.id)).toMatchObject({
    name: "input.xlsx",
    sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  expect(second.get(prepared.id)).toBeUndefined();
  const other = await second.prepare(file, progress);
  first.release(prepared.id);
  expect(first.get(prepared.id)).toBeUndefined();
  expect(second.get(other.id)).toBeDefined();
  expect((await first.prepare(file, progress)).id).toBe("oe-source-2");
});
