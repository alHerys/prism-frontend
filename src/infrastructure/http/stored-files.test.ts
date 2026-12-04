import { createHash, webcrypto } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createHttpClient, ServerError } from "./client";
import { createStoredFileSender } from "./stored-files";
import { fakeStoredFiles } from "./testing/fake-stored-files";

vi.stubGlobal("crypto", webcrypto);

const bytesOf = (size: number) => {
  const bytes = new Uint8Array(size);
  for (let i = 0; i < size; i++) bytes[i] = (i * 7) % 251;
  return bytes.buffer;
};
const sha = (bytes: ArrayBuffer) =>
  createHash("sha256").update(new Uint8Array(bytes)).digest("hex");
const file = (size: number) => ({
  bytes: bytesOf(size),
  filename: "OE.xlsx",
  kind: "SPREADSHEET" as const,
});

function setup(fail?: (path: string, method: string) => Response | Error | undefined) {
  const server = fakeStoredFiles();
  const request = vi.fn(async (url: string, init: RequestInit) => {
    const failure = fail?.(url, init.method ?? "GET");
    if (failure instanceof Error) throw failure;
    if (failure) return failure;
    return server.handle(url, init) ?? Response.json({}, { status: 404 });
  });
  const waits: number[] = [];
  const sender = createStoredFileSender(createHttpClient({ request }), {
    partBytes: 1024,
    wait: async (milliseconds) => {
      waits.push(milliseconds);
    },
  });
  const parts = () =>
    request.mock.calls
      .filter(([, init]) => init.method === "PUT")
      .map(([url]) => Number(url.split("/").pop()));
  return { server, request, sender, waits, parts };
}

describe("Sending a file in parts", () => {
  it("starts with the file's size and SHA-256, sends each part as raw bytes, and names it whole", async () => {
    const { server, request, sender, parts } = setup();
    const sent = file(2500);
    const stored = await sender.send(sent);
    expect(stored).toEqual({ id: expect.any(String), sha256: sha(sent.bytes) });
    const [, start] = request.mock.calls[0];
    expect(JSON.parse(String(start.body))).toEqual({
      filename: "OE.xlsx",
      byte_size: 2500,
      sha256: sha(sent.bytes),
      kind: "SPREADSHEET",
      part_size: 1024,
    });
    expect(parts()).toEqual([1, 2, 3]);
    const put = request.mock.calls.find(([, init]) => init.method === "PUT")![1];
    expect(put.body).toBeInstanceOf(ArrayBuffer);
    expect((put.headers as Record<string, string>)["Content-Type"]).toBe(
      "application/octet-stream",
    );
    expect(Buffer.from(server.fileOf(stored.id)!).equals(Buffer.from(sent.bytes))).toBe(true);
  });

  it("sends a part again after a lost connection, waiting 1 s first", async () => {
    let failed = 0;
    const { sender, waits, parts } = setup((path, method) =>
      method === "PUT" && path.endsWith("/parts/2") && failed++ < 1
        ? new Response("<html>Bad gateway</html>", { status: 502 })
        : undefined,
    );
    await sender.send(file(2500));
    expect(parts()).toEqual([1, 2, 2, 3]);
    expect(waits).toEqual([1000]);
  });

  it("tells a lost connection after four tries of one part, waiting 1, 2 and 4 s", async () => {
    const { sender, waits, parts } = setup((path, method) =>
      method === "PUT" && path.endsWith("/parts/2") ? new TypeError("Failed to fetch") : undefined,
    );
    const error = await sender.send(file(2500)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServerError);
    expect(error).toMatchObject({
      code: "UNREACHABLE",
      message: "Koneksi ke server terputus. Coba lagi.",
    });
    expect(parts()).toEqual([1, 2, 2, 2, 2]);
    expect(waits).toEqual([1000, 2000, 4000]);
  });

  it("resumes from the parts the server holds when the same file is sent again", async () => {
    let cut = true;
    const { sender, parts } = setup((path, method) =>
      cut && method === "PUT" && path.endsWith("/parts/3")
        ? new TypeError("Failed to fetch")
        : undefined,
    );
    const sent = file(4000);
    await expect(sender.send(sent)).rejects.toMatchObject({ code: "UNREACHABLE" });
    cut = false;
    const before = parts().length;
    await sender.send(sent);
    expect(parts().slice(before)).toEqual([3, 4]);
  });

  it("sends nothing when the server already holds the file whole", async () => {
    const { sender, parts, request } = setup();
    const sent = file(2500);
    const first = await sender.send(sent);
    const count = parts().length;
    expect(await sender.send(sent)).toEqual(first);
    expect(parts()).toHaveLength(count);
    expect(request.mock.calls.at(-1)![1].method).toBe("POST");
  });

  it("sends nothing for a file the server holds whole in parts of another size", async () => {
    const { server, sender, parts, request } = setup();
    const sent = file(2500);
    // Kept whole while the part size was larger.
    const start = (partSize: number) =>
      server.handle("/api/stored-files", {
        method: "POST",
        body: JSON.stringify({
          filename: "OE.xlsx",
          byte_size: 2500,
          sha256: sha(sent.bytes),
          kind: "SPREADSHEET",
          part_size: partSize,
        }),
      })!;
    const { id } = (await start(2048).json()) as { id: string };
    for (const number of [1, 2])
      server.handle(`/api/stored-files/${id}/parts/${number}`, {
        method: "PUT",
        body: sent.bytes.slice((number - 1) * 2048, number * 2048),
      });
    expect(server.fileOf(id)).toBeDefined();

    expect(await sender.send(sent)).toEqual({ id, sha256: sha(sent.bytes) });
    expect(parts()).toEqual([]);
    expect(request).toHaveBeenCalledOnce();
  });

  it("sends parts of the size the server answered for an upload under way", async () => {
    const server = fakeStoredFiles();
    const sent = file(2500);
    // A server that took an upload under way in parts of 2 KiB.
    const request = vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        return server.handle(url, { ...init, body: JSON.stringify({ ...body, part_size: 2048 }) })!;
      }
      return server.handle(url, init)!;
    });
    const sender = createStoredFileSender(createHttpClient({ request }), {
      partBytes: 1024,
      wait: async () => undefined,
    });
    const stored = await sender.send(sent);
    const sizes = request.mock.calls
      .filter(([, init]) => init.method === "PUT")
      .map(([, init]) => (init.body as ArrayBuffer).byteLength);
    expect(sizes).toEqual([2048, 452]);
    expect(Buffer.from(server.fileOf(stored.id)!).equals(Buffer.from(sent.bytes))).toBe(true);
  });

  it("starts a new upload once when the server lost the one under way", async () => {
    const { server, sender, parts } = setup();
    const sent = file(2500);
    let swept = false;
    server.beforePart = (id, number) => {
      if (number === 2 && !swept) {
        swept = true;
        server.sweep(id);
      }
    };
    const stored = await sender.send(sent);
    expect(parts()).toEqual([1, 2, 1, 2, 3]);
    expect(server.fileOf(stored.id)).toBeDefined();
  });

  it("refuses a file the server refuses, without sending it again", async () => {
    const { server, sender, parts } = setup();
    server.refuseWhole = { status: 422, code: "DOCUMENT_UNREADABLE" };
    await expect(sender.send(file(1500))).rejects.toMatchObject({ code: "DOCUMENT_UNREADABLE" });
    expect(parts()).toEqual([1, 2]);
  });

  it("stops when its caller cancels", async () => {
    const controller = new AbortController();
    const { sender, parts } = setup((path, method) => {
      if (method === "PUT" && path.endsWith("/parts/1")) controller.abort();
      return undefined;
    });
    await expect(sender.send(file(2500), controller.signal)).rejects.toBeDefined();
    expect(parts()).toEqual([1]);
  });
});

describe("A step that names a stored file", () => {
  it("sends the file, then names it", async () => {
    const { sender } = setup();
    const sent = file(1500);
    const step = vi.fn(async (stored: { id: string; sha256: string }) => stored.id);
    const id = await sender.withStoredFile(sent, step);
    expect(step).toHaveBeenCalledOnce();
    expect(step.mock.calls[0][0]).toEqual({ id, sha256: sha(sent.bytes) });
  });

  it("names a known stored file without sending anything", async () => {
    const { sender, request } = setup();
    const step = vi.fn(async () => "ok");
    await sender.withStoredFile(file(1500), step, { known: { id: "u-1", sha256: "a".repeat(64) } });
    expect(request).not.toHaveBeenCalled();
    expect(step).toHaveBeenCalledWith({ id: "u-1", sha256: "a".repeat(64) });
  });

  it("sends the file again once when the server no longer holds it, then asks the step again", async () => {
    const { sender, parts } = setup();
    const sent = file(1500);
    const step = vi
      .fn<(stored: { id: string }) => Promise<string>>()
      .mockRejectedValueOnce(new ServerError("STORED_FILE_NOT_FOUND", "gone", 404))
      .mockResolvedValue("saved");
    const known = { id: "swept", sha256: sha(sent.bytes) };
    expect(await sender.withStoredFile(sent, step, { known })).toBe("saved");
    expect(step).toHaveBeenCalledTimes(2);
    expect(step.mock.calls[1][0].id).not.toBe("swept");
    expect(parts()).toEqual([1, 2]);
  });

  it("sends again only once, and leaves other refusals to the step", async () => {
    const { sender } = setup();
    const gone = vi.fn(async () => {
      throw new ServerError("STORED_FILE_NOT_FOUND", "gone", 404);
    });
    await expect(sender.withStoredFile(file(1500), gone)).rejects.toMatchObject({
      code: "STORED_FILE_NOT_FOUND",
    });
    expect(gone).toHaveBeenCalledTimes(2);
    const refused = vi.fn(async () => {
      throw new ServerError("OE_WORKSPACE_DRAFT", "draft", 409);
    });
    await expect(sender.withStoredFile(file(1500), refused)).rejects.toMatchObject({
      code: "OE_WORKSPACE_DRAFT",
    });
    expect(refused).toHaveBeenCalledOnce();
  });
});
