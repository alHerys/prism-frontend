// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createHttpClient } from "./client";
import { createServerRuntime } from "./runtime";
import { procurementServerModule, readActivity, readProcurement } from "./procurement";
import type { SessionEndReason } from "../../shared/kernel/session";
import type { IntakeItem } from "../../modules/documents/domain/intake";

const draft = {
  name: "Pengecatan Tangki",
  number: "PRC-1",
  functionName: "asset operation kalimantan",
  category: "Jasa",
} as const;

const ACCOUNTS = {
  dewi: { account_id: "acc-dewi", name: "Dewi Evaluator" },
  raka: { account_id: "acc-raka", name: "Raka Evaluator" },
};

interface WireVendor {
  id: string;
  procurement_id: string;
  name: string;
  created_at: string;
}
interface WireProcurement {
  id: string;
  name: string;
  number: string;
  function_name: string;
  category: string;
  revision: number;
  created_at: string;
  vendors: WireVendor[];
}

const error = (status: number, code: string, issues: unknown[] = []) =>
  Response.json({ error: { code, message: "rejected", issues } }, { status });

/** A backend answering as the PRISM API does; `actor` is whoever is signed in there. */
function fakeBackend(actor: { account_id: string; name: string } = ACCOUNTS.dewi) {
  const procurements: WireProcurement[] = [];
  const activities: unknown[] = [];
  let sequence = 0;
  // Before any time the browser writes now, so the order of merged Aktivitas is known.
  const at = () => `2020-01-01T0${Math.min(9, sequence)}:00:00.000000+00:00`;
  const record = (procurementId: string, type: string, summary: string) =>
    activities.unshift({
      id: `act-${++sequence}`,
      created_at: at(),
      procurement_id: procurementId,
      module: "PROCUREMENT",
      type,
      summary,
      snapshot_id: null,
      actor: state.actor,
    });
  const state = { actor, sessionEnded: false, refuse: undefined as Response | undefined };
  const request = vi.fn(async (url: string, init: RequestInit): Promise<Response> => {
    if (state.sessionEnded)
      return Response.json({ error_code: "SESSION_EXPIRED" }, { status: 401 });
    if (state.refuse && init.method === "POST") return state.refuse;
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, string>) : {};
    if (url === "/api/procurements" && init.method === "POST") {
      const created: WireProcurement = {
        id: `proc-${++sequence}`,
        name: body.name.trim(),
        number: body.number.trim(),
        function_name: body.function_name,
        category: body.category,
        revision: 1,
        created_at: at(),
        vendors: [],
      };
      procurements.unshift(created);
      record(created.id, "CREATED", `Pengadaan ${created.name} dibuat`);
      return Response.json(created, { status: 201 });
    }
    const vendorPath = /^\/api\/procurements\/([^/]+)\/vendors$/.exec(url);
    if (vendorPath && init.method === "POST") {
      const procurement = procurements.find((p) => p.id === vendorPath[1]);
      if (!procurement) return error(404, "PROCUREMENT_NOT_FOUND");
      const vendor = {
        id: `vendor-server-${++sequence}`,
        procurement_id: procurement.id,
        name: body.name,
        created_at: at(),
      };
      procurement.vendors.push(vendor);
      procurement.revision++;
      record(procurement.id, "VENDOR_ADDED", `Vendor ${vendor.name} ditambahkan`);
      return Response.json(
        { ...vendor, procurement_revision: procurement.revision },
        { status: 201 },
      );
    }
    if (url === "/api/procurements") return Response.json({ items: procurements });
    if (url === "/api/activities") return Response.json({ items: activities });
    return error(404, "RESOURCE_NOT_FOUND");
  });
  return { procurements, activities, request, state };
}

function connect(
  backend: ReturnType<typeof fakeBackend>,
  onSessionEnd?: (reason: SessionEndReason) => void,
) {
  return createServerRuntime({
    client: createHttpClient({ request: backend.request, onSessionEnd }),
    modules: [procurementServerModule],
  });
}

const calls = (backend: ReturnType<typeof fakeBackend>) =>
  backend.request.mock.calls.map(([url, init]) => `${init.method} ${url}`);

describe("Pengadaan on the server", () => {
  it("creates a Pengadaan with snake_case fields, then shows the server's record and Aktivitas", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const created = await runtime.procurement.gateway.createProcurement(draft);
    expect(created).toEqual({
      id: "proc-1",
      name: "Pengecatan Tangki",
      number: "PRC-1",
      functionName: "Asset Operation Kalimantan",
      category: "Jasa",
      createdAt: "2020-01-01T01:00:00.000000+00:00",
      preferenceRevision: 0,
      preferenceConfirmed: false,
    });
    const [, init] = backend.request.mock.calls.find(([, i]) => i.method === "POST")!;
    // The page spells the Fungsi as the list does and never sends an actor.
    expect(JSON.parse(String(init.body))).toEqual({
      name: "Pengecatan Tangki",
      number: "PRC-1",
      function_name: "Asset Operation Kalimantan",
      category: "Jasa",
    });
    const data = runtime.procurement.queries.getSnapshot();
    expect(data.procurements).toEqual([created]);
    expect(data.events).toEqual([
      {
        id: "act-2",
        createdAt: "2020-01-01T02:00:00.000000+00:00",
        procurementId: "proc-1",
        module: "PROCUREMENT",
        type: "CREATED",
        summary: "Pengadaan Pengecatan Tangki dibuat",
        actor: { accountId: "acc-dewi", name: "Dewi Evaluator" },
      },
    ]);
    expect(calls(backend)).toEqual([
      "GET /api/procurements",
      "GET /api/activities",
      "POST /api/procurements",
      "GET /api/procurements",
      "GET /api/activities",
    ]);
  });

  it("shows a Pengadaan another Akun made after a reload, with that Akun as actor", async () => {
    const backend = fakeBackend(ACCOUNTS.raka);
    const other = connect(backend);
    await other.runtime.procurement.gateway.createProcurement(draft);
    backend.state.actor = ACCOUNTS.dewi;
    const { runtime, reload } = connect(backend);
    expect(runtime.procurement.queries.getSnapshot().procurements).toEqual([]);
    await reload();
    const data = runtime.procurement.queries.getSnapshot();
    expect(data.procurements.map((p) => p.id)).toEqual(["proc-1"]);
    expect(data.events[0].actor).toEqual({ accountId: "acc-raka", name: "Raka Evaluator" });
  });

  it("adds a Vendor on the server and reloads it into the Pengadaan", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const p = await runtime.procurement.gateway.createProcurement(draft);
    const vendor = await runtime.procurement.gateway.addVendor(p.id, "  PT Contoh Jaya ");
    expect(vendor).toEqual({
      id: "vendor-server-3",
      procurementId: p.id,
      name: "PT Contoh Jaya",
      createdAt: "2020-01-01T03:00:00.000000+00:00",
    });
    const data = runtime.procurement.queries.getSnapshot();
    expect(data.vendors).toEqual([vendor]);
    expect(data.events.map((e) => e.type)).toEqual(["VENDOR_ADDED", "CREATED"]);
  });

  it("refuses on the page first, with the same words as the mock runtime", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const gateway = runtime.procurement.gateway;
    await expect(gateway.createProcurement({ ...draft, functionName: "Lainnya" })).rejects.toThrow(
      "Pilih Fungsi.",
    );
    const p = await gateway.createProcurement(draft);
    await gateway.addVendor(p.id, "PT Jaya");
    await expect(gateway.addVendor(p.id, "pt jaya")).rejects.toThrow("Vendor sudah terdaftar.");
    await expect(gateway.createProcurement(draft)).rejects.toThrow(
      "Nomor pengadaan sudah digunakan.",
    );
    expect(calls(backend).filter((call) => call.startsWith("POST"))).toHaveLength(2);
  });

  it.each([
    [error(409, "DUPLICATE_NUMBER"), "DUPLICATE", "Nomor pengadaan sudah digunakan."],
    [error(422, "FUNGSI_UNKNOWN"), "REQUIRED", "Pilih Fungsi."],
    [error(422, "CATEGORY_REQUIRED"), "REQUIRED", "Pilih Barang, Jasa, atau keduanya."],
    [
      error(422, "FIELD_REQUIRED", [{ code: "REQUIRED", field: "number" }]),
      "REQUIRED",
      "Nomor pengadaan wajib diisi.",
    ],
    [
      error(409, "STALE_REVISION"),
      "STALE_REVISION",
      "Data telah berubah. Buka kembali versi terbaru.",
    ],
  ])(
    "explains a server refusal of a new Pengadaan in the page's words",
    async (answer, code, message) => {
      const backend = fakeBackend();
      const { runtime, reload } = connect(backend);
      await reload();
      backend.state.refuse = answer;
      await expect(runtime.procurement.gateway.createProcurement(draft)).rejects.toMatchObject({
        code,
        message,
      });
      // A refused command does not reload.
      expect(calls(backend)).toEqual([
        "GET /api/procurements",
        "GET /api/activities",
        "POST /api/procurements",
      ]);
    },
  );

  it("explains a refused Vendor, including one another Akun added first", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const p = await runtime.procurement.gateway.createProcurement(draft);
    backend.state.refuse = error(409, "DUPLICATE_VENDOR");
    await expect(runtime.procurement.gateway.addVendor(p.id, "PT A")).rejects.toMatchObject({
      code: "DUPLICATE",
      message: "Vendor sudah terdaftar.",
    });
    backend.state.refuse = error(422, "FIELD_REQUIRED", [{ code: "REQUIRED", field: "name" }]);
    await expect(runtime.procurement.gateway.addVendor(p.id, "PT B")).rejects.toThrow(
      "Nama vendor wajib diisi.",
    );
  });

  it("tells the page the session ended when a command meets an ended session", async () => {
    const backend = fakeBackend();
    const ended = vi.fn();
    const { runtime, reload } = connect(backend, ended);
    await reload();
    backend.state.sessionEnded = true;
    await expect(runtime.procurement.gateway.createProcurement(draft)).rejects.toMatchObject({
      code: "SESSION_EXPIRED",
    });
    expect(ended).toHaveBeenCalledWith("SESSION_EXPIRED");
    expect(runtime.procurement.queries.getSnapshot().procurements).toEqual([]);
  });

  it("keeps what other modules still hold in the browser across a reload", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const p = await runtime.procurement.gateway.createProcurement(draft);
    // Preferences are still a browser record; a reload from the server keeps them.
    await runtime.hea.gateway.setPreferences(
      p.id,
      { preferensi_barang: "0.1", preferensi_jasa: "0.05" },
      0,
    );
    await reload();
    const kept = runtime.procurement.queries.getSnapshot();
    expect(kept.procurements[0]).toMatchObject({
      preferences: { preferensi_barang: "0.1", preferensi_jasa: "0.05" },
      preferenceRevision: 1,
    });
    // The browser's own Aktivitas stay, ordered with the server's by time.
    expect(kept.events.map((e) => `${e.module} ${e.type}`)).toEqual([
      "HEA CORRECTED",
      "PROCUREMENT CREATED",
    ]);
  });

  it("refuses an answer outside the contract", async () => {
    const answers = [
      {
        items: [
          {
            id: "p",
            name: "A",
            number: "1",
            function_name: "X",
            category: "Lainnya",
            created_at: "2026-11-23T00:00:00Z",
            vendors: [],
          },
        ],
      },
      {
        items: [
          {
            id: "p",
            name: "A",
            number: "1",
            function_name: "X",
            category: "Jasa",
            created_at: "kemarin",
            vendors: [],
          },
        ],
      },
    ];
    for (const answer of answers) expect(() => answer.items.map(readProcurement)).toThrow();
    expect(() =>
      readActivity({
        id: "a",
        created_at: "2026-11-23T00:00:00Z",
        module: "OTHER",
        type: "X",
        summary: "s",
        actor: ACCOUNTS.dewi,
      }),
    ).toThrow();
    expect(() =>
      readActivity({
        id: "a",
        created_at: "2026-11-23T00:00:00Z",
        module: "BANK",
        type: "X",
        summary: "s",
        actor: null,
      }),
    ).toThrow();
    const request = vi.fn(async () => Response.json({ items: answers[0].items }));
    const { reload, runtime } = createServerRuntime({
      client: createHttpClient({ request }),
      modules: [procurementServerModule],
    });
    await expect(reload()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
    expect(runtime.procurement.queries.getSnapshot().procurements).toEqual([]);
  });
});

describe("Form A5 kept in the browser on a Pengadaan from the server", () => {
  const values = { hpb: "1000", hpj: "300", knb: "25", tkdn_barang: "0.4", tkdn_jasa: "0.3" };
  function a5(vendorName: string, hash: string, target?: IntakeItem["target"]): IntakeItem {
    return {
      id: `item-${hash}`,
      phase: "ready",
      source: { id: `source-${hash}`, path: "blob:source", name: `${hash}.pdf`, sha256: hash },
      candidate: { sha256: hash, vendorName, values, warnings: [], sources: [] },
      values: { ...values },
      vendorName,
      acknowledged: false,
      ...(target ? { target } : {}),
    };
  }

  it("survives later reloads; a Vendor it adds stays in this tab only", async () => {
    const backend = fakeBackend();
    const { runtime, reload } = connect(backend);
    await reload();
    const p = await runtime.procurement.gateway.createProcurement(draft);
    const onServer = await runtime.procurement.gateway.addVendor(p.id, "PT Server");
    const publication = runtime.intake.publication;
    // A5 for a Vendor already on the server, and one that brings a new Vendor with it.
    const target = publication.existing(p.id).find((v) => v.id === onServer.id)!;
    await publication.publish(p.id, a5("PT Server", "hash-1", target));
    await publication.publish(p.id, a5("PT Lokal", "hash-2"));
    const before = runtime.documents.queries.getSnapshot().documents;
    const local = runtime.procurement.queries
      .getSnapshot()
      .vendors.find((v) => v.name === "PT Lokal")!;

    // Another command reloads from the server.
    await runtime.procurement.gateway.addVendor(p.id, "PT Ketiga");
    const data = runtime.procurement.queries.getSnapshot();
    expect(runtime.documents.queries.getSnapshot().documents).toEqual(before);
    expect(data.vendors.map((v) => v.name)).toEqual(["PT Server", "PT Ketiga", "PT Lokal"]);
    expect(before.map((d) => d.vendorId)).toEqual([onServer.id, local.id]);
    // The server never heard of PT Lokal: another Akun does not see it.
    expect(backend.procurements[0].vendors.map((v) => v.name)).toEqual(["PT Server", "PT Ketiga"]);
    expect(data.events.filter((e) => e.type === "CONFIRMED")).toHaveLength(2);

    // If another Akun adds the same name on the server, this tab shows both until it reloads.
    backend.state.actor = ACCOUNTS.raka;
    const other = connect(backend);
    await other.reload();
    await other.runtime.procurement.gateway.addVendor(p.id, "PT Lokal");
    await reload();
    expect(
      runtime.procurement.queries.getSnapshot().vendors.filter((v) => v.name === "PT Lokal"),
    ).toHaveLength(2);
  });
});

it("shows what was saved even when the reload after it fails", async () => {
  const backend = fakeBackend();
  const { runtime, reload } = connect(backend);
  await reload();
  const answer = backend.request.getMockImplementation()!;
  backend.request.mockImplementation(async (url, init) => {
    if (init.method !== "POST") throw new TypeError("Failed to fetch");
    return answer(url, init);
  });
  const p = await runtime.procurement.gateway.createProcurement(draft);
  const vendor = await runtime.procurement.gateway.addVendor(p.id, "PT A");
  const data = runtime.procurement.queries.getSnapshot();
  expect(data.procurements).toEqual([p]);
  expect(data.vendors).toEqual([vendor]);
  // The next reload brings the server's Aktivitas and replaces the stand-ins.
  backend.request.mockImplementation(answer);
  await reload();
  expect(runtime.procurement.queries.getSnapshot().events).toHaveLength(2);
  expect(runtime.procurement.queries.getSnapshot().vendors).toEqual([vendor]);
});
