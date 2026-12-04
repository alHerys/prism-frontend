// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createHttpClient, loadFailureMessage, ServerError } from "./client";

const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const asText = (value: unknown) => {
  if (typeof value !== "string") throw new Error("Invalid");
  return value;
};

describe("shared HTTP client", () => {
  it("sends JSON under /api with the session cookie and reads the answer", async () => {
    const request = vi.fn(async () => json(200, { name: "Pengecatan" }));
    const client = createHttpClient({ request });
    const name = await client.request("/procurements", {
      method: "POST",
      body: { name: "Pengecatan" },
      read: (value) => asText((value as { name: unknown }).name),
    });
    expect(name).toBe("Pengecatan");
    const [url, init] = request.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/procurements");
    expect(init.credentials).toBe("include");
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"name":"Pengecatan"}');
    expect(init.headers).toMatchObject({ "Content-Type": "application/json" });
  });

  it("sends bytes as they are, with the caller's headers", async () => {
    const request = vi.fn(async () => json(204, undefined));
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    await createHttpClient({ baseUrl: "/api/", request }).request("documents", {
      method: "POST",
      body: bytes,
      headers: { "Content-Type": "application/pdf" },
      read: () => undefined,
    });
    const [url, init] = request.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/documents");
    expect(init.body).toBe(bytes);
    expect(init.headers).toMatchObject({ "Content-Type": "application/pdf" });
  });

  it("reads the single error shape with its issues", async () => {
    const client = createHttpClient({
      request: async () =>
        json(409, {
          error: {
            code: "STALE_REVISION",
            message: "The record changed.",
            issues: [{ code: "REVISION", field: "expected_revision" }, { field: "x" }],
          },
        }),
    });
    const error = await client.request("/x", { read: () => 1 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServerError);
    expect(error).toMatchObject({
      code: "STALE_REVISION",
      message: "The record changed.",
      status: 409,
      issues: [{ code: "REVISION", field: "expected_revision" }],
    });
  });

  it.each([
    ["SESSION_EXPIRED", { error: { code: "SESSION_EXPIRED", message: "Ended.", issues: [] } }],
    ["ACCOUNT_INACTIVE", { error: { code: "ACCOUNT_INACTIVE", message: "Inactive.", issues: [] } }],
    ["SESSION_EXPIRED", { error_code: "SESSION_EXPIRED" }],
    ["ACCOUNT_INACTIVE", { error_code: "ACCOUNT_INACTIVE" }],
  ])(
    "tells the session handling when a request finds the session ended (%s)",
    async (code, body) => {
      const onSessionEnd = vi.fn();
      const client = createHttpClient({ request: async () => json(401, body), onSessionEnd });
      await expect(client.request("/x", { read: () => 1 })).rejects.toMatchObject({
        code,
        // Never the bare code: the page shows this where the command failed.
        message:
          code === "SESSION_EXPIRED"
            ? "Sesi berakhir. Masuk lagi, lalu ulangi."
            : "Akun ini sudah nonaktif. Hubungi Admin PRISM.",
      });
      expect(onSessionEnd).toHaveBeenCalledExactlyOnceWith(code);
    },
  );

  it("does not end the session for other refusals", async () => {
    const onSessionEnd = vi.fn();
    const client = createHttpClient({
      request: async () => json(404, { error: { code: "NOT_FOUND", message: "", issues: [] } }),
      onSessionEnd,
    });
    await expect(client.request("/x", { read: () => 1 })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(onSessionEnd).not.toHaveBeenCalled();
  });

  it("turns a dropped connection into UNREACHABLE", async () => {
    const onSessionEnd = vi.fn();
    const client = createHttpClient({
      request: async () => {
        throw new TypeError("Failed to fetch");
      },
      onSessionEnd,
    });
    await expect(client.request("/x", { read: () => 1 })).rejects.toMatchObject({
      code: "UNREACHABLE",
      status: 0,
    });
    expect(onSessionEnd).not.toHaveBeenCalled();
  });

  it("passes a cancellation through instead of calling it UNREACHABLE", async () => {
    const controller = new AbortController();
    controller.abort();
    const cancelled = new DOMException("Aborted", "AbortError");
    const client = createHttpClient({
      request: async () => {
        throw cancelled;
      },
    });
    await expect(client.request("/x", { signal: controller.signal, read: () => 1 })).rejects.toBe(
      cancelled,
    );
  });

  it("refuses answers it cannot read", async () => {
    const broken = createHttpClient({
      request: async () => new Response("<html>", { status: 500 }),
    });
    await expect(broken.request("/x", { read: () => 1 })).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
      status: 500,
    });
    const notJson = createHttpClient({ request: async () => new Response("<html>") });
    await expect(notJson.request("/x", { read: () => 1 })).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
    const wrongShape = createHttpClient({ request: async () => json(200, { name: 3 }) });
    await expect(
      wrongShape.request("/x", { read: (v) => asText((v as { name: unknown }).name) }),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE", status: 200 });
  });

  it("reads an empty success as undefined", async () => {
    const client = createHttpClient({ request: async () => new Response(null, { status: 204 }) });
    await expect(client.request("/x", { method: "DELETE", read: (v) => v })).resolves.toBe(
      undefined,
    );
  });
});

describe("a connection cut between the page and PRISM", () => {
  const LOST = "Koneksi ke server terputus. Coba lagi.";
  // What the proxy in front of PRISM answers when it loses the backend on the way.
  const answers: [string, () => Response][] = [
    [
      "the proxy's own JSON",
      () =>
        json(502, { error: { code: "502", message: "An error occurred with this application." } }),
    ],
    ["an empty answer", () => new Response(null, { status: 502 })],
    ["a page of its own", () => new Response("<html>Bad Gateway</html>", { status: 502 })],
    ["a timeout", () => new Response("upstream timed out", { status: 504 })],
    ["a stopped backend", () => json(503, { status: "error", code: 503, message: "down" })],
  ];

  it.each(answers)("reads %s as a lost connection", async (_, answer) => {
    const client = createHttpClient({ request: async () => answer() });
    const error = await client
      .request("/x", { method: "POST", read: () => 1 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServerError);
    expect(error).toMatchObject({ code: "UNREACHABLE", message: LOST });
  });

  it("reads an answer Vercel names as its own as a lost connection, whatever its body", async () => {
    const client = createHttpClient({
      request: async () =>
        new Response(JSON.stringify({ error: { code: "ROUTER_EXTERNAL_TARGET_ERROR" } }), {
          status: 502,
          headers: { "x-vercel-error": "ROUTER_EXTERNAL_TARGET_CONNECTION_ERROR_CD8" },
        }),
    });
    await expect(client.request("/x", { method: "POST", read: () => 1 })).rejects.toMatchObject({
      code: "UNREACHABLE",
      message: LOST,
    });
  });

  it("keeps PRISM's own refusals on the same statuses", async () => {
    const notRead = createHttpClient({
      request: async () =>
        json(503, { error: { code: "SPREADSHEET_NOT_READ", message: "Not read" } }),
    });
    await expect(notRead.request("/x", { method: "POST", read: () => 1 })).rejects.toMatchObject({
      code: "SPREADSHEET_NOT_READ",
      status: 503,
    });
    const failed = createHttpClient({
      request: async () => json(500, { error: { code: "INTERNAL_ERROR", message: "Failed" } }),
    });
    await expect(failed.request("/x", { method: "POST", read: () => 1 })).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
      status: 500,
    });
  });

  it("asks once more for a page's data before telling", async () => {
    const request = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(json(200, { name: "Pengecatan" }));
    const client = createHttpClient({ request });
    const name = await client.request("/procurements", {
      read: (value) => asText((value as { name: unknown }).name),
    });
    expect(name).toBe("Pengecatan");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("tells after the second lost answer for a page's data", async () => {
    const request = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const client = createHttpClient({ request });
    await expect(client.request("/procurements", { read: () => 1 })).rejects.toMatchObject({
      code: "UNREACHABLE",
    });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("does not send a change twice by itself", async () => {
    const request = vi.fn(async () => new Response(null, { status: 502 }));
    const client = createHttpClient({ request });
    await expect(
      client.request("/procurements", { method: "POST", body: {}, read: () => 1 }),
    ).rejects.toMatchObject({ code: "UNREACHABLE" });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("does not ask again for a cancelled request", async () => {
    const controller = new AbortController();
    const request = vi.fn(async () => {
      controller.abort();
      return new Response(null, { status: 502 });
    });
    const client = createHttpClient({ request });
    await expect(
      client.request("/procurements", { signal: controller.signal, read: () => 1 }),
    ).rejects.toMatchObject({ code: "UNREACHABLE" });
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe("an answer read as it comes", () => {
  it("hands over an accepted answer unread, with the caller's headers", async () => {
    const answer = new Response("event: progress\n\n", {
      headers: { "Content-Type": "text/event-stream" },
    });
    const request = vi.fn(async () => answer);
    const client = createHttpClient({ request });

    const opened = await client.open("/spreadsheet-readings/stream", {
      method: "POST",
      headers: { Accept: "text/event-stream" },
      body: { filename: "OE.xlsx" },
    });

    expect(opened).toBe(answer);
    expect(request).toHaveBeenCalledWith("/api/spreadsheet-readings/stream", {
      method: "POST",
      headers: { Accept: "text/event-stream", "Content-Type": "application/json" },
      body: JSON.stringify({ filename: "OE.xlsx" }),
      credentials: "include",
      signal: undefined,
    });
  });

  it("refuses as a request does, and tells a session that ended", async () => {
    const onSessionEnd = vi.fn();
    const answers = [
      json(413, { error: { code: "DOCUMENT_TOO_LARGE", message: "Too large.", issues: [] } }),
      json(401, { error_code: "SESSION_EXPIRED" }),
    ];
    const client = createHttpClient({ request: async () => answers.shift()!, onSessionEnd });

    await expect(client.open("/stream", { method: "POST" })).rejects.toMatchObject({
      code: "DOCUMENT_TOO_LARGE",
      status: 413,
    });
    await expect(client.open("/stream", { method: "POST" })).rejects.toMatchObject({
      code: "SESSION_EXPIRED",
    });
    expect(onSessionEnd).toHaveBeenCalledWith("SESSION_EXPIRED");
  });
});

describe("loadFailureMessage", () => {
  it("tells the Evaluator the server could not be reached when the team's data did not load", async () => {
    const down = createHttpClient({ request: async () => Promise.reject(new TypeError("fetch")) });
    const failing = createHttpClient({
      request: async () => json(500, { error: { code: "UNEXPECTED_ERROR", message: "Error" } }),
    });
    const proxy = createHttpClient({
      request: async () => new Response("<html>Bad Gateway</html>", { status: 502 }),
    });
    for (const client of [down, failing, proxy]) {
      const error = await client.request("/procurements", { read: () => 1 }).catch((e) => e);
      expect(loadFailureMessage(error)).toBe(
        "Server PRISM tidak dapat dihubungi. Periksa koneksi lalu coba lagi.",
      );
    }
    expect(loadFailureMessage(new TypeError("reader"))).toBe(
      "Server PRISM tidak dapat dihubungi. Periksa koneksi lalu coba lagi.",
    );
  });

  it("says nothing when the session ended, since the Sesi berakhir dialog already tells", async () => {
    const ended = createHttpClient({
      request: async () => json(401, { error_code: "SESSION_EXPIRED" }),
    });
    const error = await ended.request("/procurements", { read: () => 1 }).catch((e) => e);
    expect(loadFailureMessage(error)).toBeUndefined();
    expect(loadFailureMessage(new ServerError("ACCOUNT_INACTIVE", "", 403))).toBeUndefined();
  });

  it("keeps the client's words for an answer it could not read", () => {
    expect(loadFailureMessage(new ServerError("INVALID_RESPONSE", "x", 200))).toBe(
      "Jawaban server tidak dapat dibaca. Coba lagi.",
    );
  });
});
