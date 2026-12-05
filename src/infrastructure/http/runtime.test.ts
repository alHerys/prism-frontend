// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHttpClient } from "./client";
import { createServerRuntime } from "./runtime";
import { withReload } from "./server-module";
import type { ServerModule } from "./server-module";
import { createLocalRuntime } from "../local/runtime";
import type { Procurement } from "../../modules/procurement/domain/models";

const draft = {
  name: "Pengecatan Tangki",
  number: "PRC-1",
  functionName: "Asset Operation Kalimantan",
  category: "Jasa",
} as const;

/** A backend holding Pengadaan, answering as the real one would. */
function fakeBackend() {
  const records: Procurement[] = [];
  const request = vi.fn(async (url: string, init: RequestInit) => {
    if (url === "/api/procurements" && init.method === "POST") {
      const body = JSON.parse(String(init.body)) as typeof draft;
      records.push({
        ...body,
        id: `server-${records.length + 1}`,
        createdAt: "2026-11-23T10:00:00+07:00",
        preferenceRevision: 0,
        preferenceConfirmed: false,
      });
      return Response.json(records.at(-1), { status: 201 });
    }
    if (url === "/api/procurements") return Response.json({ items: records });
    return Response.json(
      { error: { code: "NOT_FOUND", message: "", issues: [] } },
      { status: 404 },
    );
  });
  return { records, request };
}

/** How a later ticket connects one module: a loader and one swapped gateway. */
const procurementModule: ServerModule = {
  load: async (client) => {
    const items = await client.request("/procurements", {
      read: (value) => (value as { items: Procurement[] }).items,
    });
    return (state) => {
      state.procurements = items;
    };
  },
  connect: (services, { client, reload }) => ({
    ...services,
    procurementGateway: withReload(
      {
        ...services.procurementGateway,
        createProcurement: (input) =>
          client.request("/procurements", {
            method: "POST",
            body: input,
            read: (value) => value as Procurement,
          }),
      },
      reload,
    ),
  }),
};

describe("server runtime", () => {
  it("opens with an empty store and no synthetic records", () => {
    const { runtime } = createServerRuntime({ client: createHttpClient({ request: vi.fn() }) });
    expect(runtime.procurement.queries.getSnapshot().procurements).toEqual([]);
    expect(runtime.documents.queries.getSnapshot().documents).toEqual([]);
    expect(runtime.evaluations.queries.getSnapshot().events).toEqual([]);
    expect(runtime.evaluations.queries.getSnapshot().snapshots).toEqual([]);
    expect(runtime.historicalPrices.queries.getSnapshot().historicalItems).toEqual([]);
    // The mock runtime still opens with its synthetic Bank Data OE.
    expect(
      createLocalRuntime(true, true).historicalPrices.queries.getSnapshot().historicalItems,
    ).not.toEqual([]);
  });

  // Bantuan Estimasi, HEA and Harga Timpang wait through `delay` before they run.
  describe("wait before a calculation", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("ends at once in the server runtime", async () => {
      const { runtime } = createServerRuntime({ client: createHttpClient({ request: vi.fn() }) });
      let done = false;
      void runtime.delay(800).then(() => (done = true));
      await vi.advanceTimersByTimeAsync(0);
      expect(done).toBe(true);
    });

    it("lasts 800 ms in the mock runtime, so its loading states still show", async () => {
      let done = false;
      void createLocalRuntime(true, true)
        .delay(800)
        .then(() => (done = true));
      await vi.advanceTimersByTimeAsync(799);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(done).toBe(true);
    });
  });

  it("keeps modules without an HTTP adapter running in the browser", async () => {
    const request = vi.fn();
    const { runtime } = createServerRuntime({ client: createHttpClient({ request }), modules: [] });
    await runtime.procurement.gateway.createProcurement(draft);
    expect(runtime.procurement.queries.getSnapshot().procurements).toHaveLength(1);
    expect(request).not.toHaveBeenCalled();
  });

  it("sends a connected module's command to the server, then reloads the store from it", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = createServerRuntime({
      client: createHttpClient({ request: backend.request }),
      modules: [procurementModule],
    });
    await reload();
    expect(runtime.procurement.queries.getSnapshot().procurements).toEqual([]);
    const published = vi.fn(() =>
      expect(runtime.procurement.queries.getSnapshot().procurements).toHaveLength(1),
    );
    const stop = runtime.procurement.queries.subscribe(published);
    await expect(runtime.procurement.gateway.createProcurement(draft)).resolves.toMatchObject({
      id: "server-1",
    });
    stop();
    expect(published).toHaveBeenCalledTimes(1);
    expect(runtime.procurement.queries.getSnapshot().procurements[0]).toMatchObject({
      id: "server-1",
      name: draft.name,
    });
    // Other modules keep the local gateway.
    expect(backend.request.mock.calls.map(([url, init]) => `${init.method} ${url}`)).toEqual([
      "GET /api/procurements",
      "POST /api/procurements",
      "GET /api/procurements",
    ]);
  });

  it("does not reload after a refused command", async () => {
    const reload = vi.fn(async () => undefined);
    const gateway = withReload(
      {
        save: async () => {
          throw new Error("refused");
        },
        name: () => "sync",
      },
      reload,
    );
    await expect(gateway.save()).rejects.toThrow("refused");
    expect(gateway.name()).toBe("sync");
    expect(reload).not.toHaveBeenCalled();
  });

  it("keeps a command's success when the reload after it fails", async () => {
    const gateway = withReload({ save: async () => "saved" }, async () => {
      throw new Error("offline");
    });
    await expect(gateway.save()).resolves.toBe("saved");
  });

  it("empties the store on clear, even when a reload is on its way", async () => {
    const backend = fakeBackend();
    backend.records.push({
      ...draft,
      id: "server-1",
      createdAt: "2026-11-23T10:00:00+07:00",
      preferenceRevision: 0,
      preferenceConfirmed: false,
    });
    const server = createServerRuntime({
      client: createHttpClient({ request: backend.request }),
      modules: [procurementModule],
    });
    await server.reload();
    expect(server.runtime.procurement.queries.getSnapshot().procurements).toHaveLength(1);
    const late = server.reload();
    server.clear();
    await late;
    expect(server.runtime.procurement.queries.getSnapshot().procurements).toEqual([]);
  });

  it("reports a failed reload, but not one the Akun left by signing out", async () => {
    const server = createServerRuntime({
      client: createHttpClient({ request: async () => Promise.reject(new TypeError("fetch")) }),
      modules: [procurementModule],
    });
    await expect(server.reload()).rejects.toMatchObject({ code: "UNREACHABLE" });
    const late = server.reload();
    server.clear();
    await expect(late).resolves.toBeUndefined();
  });
});
