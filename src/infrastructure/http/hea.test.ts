// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createHttpClient } from "./client";
import { createServerRuntime } from "./runtime";
import { procurementServerModule } from "./procurement";
import { documentsServerModule } from "./documents";
import { heaServerModule, readEvaluation } from "./hea";
import { createHEAUseCases } from "../../modules/hea/application/use-cases";
import { createDocumentsUseCases } from "../../modules/documents/application/use-cases";
import type { Snapshot } from "../../modules/evaluations/domain/models";
import { toLocalDocument } from "../local/documents/document-mapping";
import type { LocalStore } from "../local/state/store";
import type { ServerModule } from "./server-module";

const HASH = "b".repeat(64);
const DEWI = { account_id: "acc-dewi", name: "Dewi Evaluator" };
const RAKA = { account_id: "acc-raka", name: "Raka Evaluator" };
const FIGURES = {
  satu: { hpb: "1000", hpj: "400", knb: "5", tkdn_barang: "0.5", tkdn_jasa: "0.4" },
  dua: { hpb: "950", hpj: "420", knb: "2", tkdn_barang: "0.3", tkdn_jasa: "0.35" },
};

const refuse = (status: number, code: string) =>
  Response.json({ error: { code, message: "rejected", issues: [] } }, { status });

/** A result as the server sends it; the figures are invented, not calculated here. */
function result(
  id: string,
  procurementId: string,
  documents: { id: string; vendor_id: string; vendor_name: string; review: unknown }[],
  excluded: string[],
  preferences: { revision: number; preferensi_barang: string; preferensi_jasa: string },
  by = DEWI,
  at = "2026-11-23T03:00:00+00:00",
) {
  return {
    id,
    procurement_id: procurementId,
    status: excluded.length ? "PARTIAL" : "COMPLETE",
    created_at: at,
    created_by: by,
    results: documents.map((d, index) => ({
      vendor_id: d.vendor_id,
      vendor_name: d.vendor_name,
      document_id: d.id,
      document_revision: 2,
      rank: index + 1,
      tied: false,
      ...(d.review as { values: Record<string, string> }).values,
      total: "1400",
      tkdn_gabungan: index ? null : "0.47142857142857142857142857142857142857142857142857",
      kp_barang: "0.125",
      kp_jasa: "0.03",
      he_barang: "888.88888888888888888888888888888888888888888888889",
      he_jasa: "388.34951456310679611650485436893203883495145631068",
      he_gabungan: "1277.2384034519956850053937432578209277238403451996",
      hea: `${1282 + index}.2384034519956850053937432578209277238403451996`,
      hea_display: `${1282 + index}`,
    })),
    snapshot: {
      procurement: { id: procurementId, name: "Pengecatan Tangki", number: "PRC-1" },
      preferences: { ...preferences, confirmed_at: at, confirmed_by: by },
      policy: {
        policy_id: "hea-sample-v1",
        status: "provisional",
        min_tkdn_barang: "0.25",
        min_tkdn_jasa: "0.3",
        precision: 50,
      },
      documents: documents.map((d) => ({
        document_id: d.id,
        vendor_id: d.vendor_id,
        vendor_name: d.vendor_name,
        original_filename: `${d.vendor_name}.pdf`,
        sha256: HASH,
        review: d.review,
      })),
      excluded: excluded.map((name) => ({ vendor_id: `v-${name}`, vendor_name: name })),
    },
  };
}

/** The PRISM API for Pengadaan, Form A5, Preferensi and HEA, kept in memory. */
function fakeBackend() {
  const procurement = {
    id: "proc-1",
    name: "Pengecatan Tangki",
    number: "PRC-1",
    function_name: "Asset Operation Kalimantan",
    category: "Jasa",
    revision: 3,
    created_at: "2026-11-23T01:00:00+00:00",
    vendors: [
      {
        id: "v-satu",
        procurement_id: "proc-1",
        name: "PT Satu",
        created_at: "2026-11-23T01:01:00Z",
      },
      { id: "v-dua", procurement_id: "proc-1", name: "PT Dua", created_at: "2026-11-23T01:02:00Z" },
    ],
  };
  const document = (id: string, vendor: "satu" | "dua", status: string) => ({
    id,
    procurement_id: "proc-1",
    vendor_id: `v-${vendor}`,
    role: "FORM_A5",
    original_filename: `PT ${vendor}.pdf`,
    content_type: "application/pdf",
    byte_size: 10,
    sha256: HASH,
    uploaded_at: "2026-11-23T02:00:00Z",
    uploaded_by: DEWI,
    superseded_by: null as string | null,
    removed_at: null as string | null,
    extraction: {
      provider: "local",
      status: "EXTRACTED",
      candidate: null,
      warnings: [],
      failure_code: null,
      created_at: "2026-11-23T02:00:00Z",
    },
    review: {
      revision: 2,
      status,
      values: FIGURES[vendor],
      komponen_biaya: null,
      warnings: [],
      verified_issue_ids: [],
      corrected_fields: [],
      updated_at: null,
      updated_by: null,
      confirmed_at: null,
      confirmed_by: null,
    },
  });
  const documents = [
    document("doc-satu", "satu", "CONFIRMED"),
    document("doc-dua", "dua", "REVIEW_REQUIRED"),
  ];
  let preferences = {
    procurement_id: "proc-1",
    revision: 0,
    preferensi_barang: null as string | null,
    preferensi_jasa: null as string | null,
    confirmed: false,
  };
  const evaluations: ReturnType<typeof result>[] = [];
  const commands: string[] = [];
  const bodies: Record<string, unknown>[] = [];
  /** `offline` makes the reads a reload makes fail, as when the network drops after a command. */
  const state = { account: DEWI, offline: false };
  const loads = ["/api/procurements", "/api/activities", "/api/documents", "/api/hea/preferences"];
  /** A new result, or the latest one when the inputs are the same, as the server answers. */
  function calculate(selected: (typeof documents)[number][]) {
    const vendors = procurement.vendors.map((v) => v.name);
    const names = selected.map((d) => procurement.vendors.find((v) => v.id === d.vendor_id)!.name);
    const latest = evaluations[0];
    const same =
      latest &&
      JSON.stringify(latest.results.map((r) => r.document_id)) ===
        JSON.stringify(selected.map((d) => d.id)) &&
      latest.snapshot.excluded.length === vendors.length - names.length;
    if (same) return { evaluation: latest, created: false };
    const created = result(
      `eval-${evaluations.length + 1}`,
      "proc-1",
      selected.map((d, i) => ({ ...d, vendor_name: names[i] })),
      vendors.filter((name) => !names.includes(name)),
      {
        revision: preferences.revision,
        preferensi_barang: preferences.preferensi_barang!,
        preferensi_jasa: preferences.preferensi_jasa!,
      },
      state.account,
      `2026-11-23T0${3 + evaluations.length}:00:00+00:00`,
    );
    evaluations.unshift(created);
    return { evaluation: created, created: true };
  }
  /** The server brings HEA up to date in the command's own transaction. */
  function recalculate() {
    if (!preferences.confirmed) return;
    const eligible = documents.filter(
      (d) => d.review.status === "CONFIRMED" && !d.removed_at && !d.superseded_by,
    );
    if (eligible.length) calculate(eligible);
  }
  const request = vi.fn(async (url: string, init: RequestInit = {}): Promise<Response> => {
    const method = init.method ?? "GET";
    const [path] = url.split("?");
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    if (method !== "GET") {
      commands.push(`${method} ${path}`);
      bodies.push(body);
    }
    if (
      state.offline &&
      method === "GET" &&
      (loads.includes(path) || path === "/api/hea/evaluations")
    )
      throw new TypeError("Failed to fetch");
    if (path === "/api/procurements") return Response.json({ items: [procurement] });
    if (path === "/api/activities") return Response.json({ items: [] });
    if (path === "/api/documents") return Response.json({ items: documents });
    if (path === "/api/hea/preferences")
      return Response.json({ items: preferences.revision ? [preferences] : [] });
    if (path === "/api/hea/evaluations") return Response.json({ items: evaluations });
    if (path === "/api/procurements/proc-1/vendors" && method === "POST") {
      const vendor = {
        id: "v-tiga",
        procurement_id: "proc-1",
        name: String(body.name),
        created_at: "2026-11-23T04:00:00Z",
      };
      procurement.vendors.push(vendor);
      recalculate();
      return Response.json(vendor, { status: 201 });
    }
    if (path === "/api/procurements/proc-1/hea/preferences" && method === "PUT") {
      if (body.expected_revision !== preferences.revision) return refuse(409, "STALE_REVISION");
      preferences = {
        ...preferences,
        revision: preferences.revision + 1,
        preferensi_barang: String(body.preferensi_barang),
        preferensi_jasa: String(body.preferensi_jasa),
        confirmed: false,
      };
      return Response.json(preferences);
    }
    if (path === "/api/procurements/proc-1/hea/preferences/confirmation") {
      if (body.expected_revision !== preferences.revision) return refuse(409, "STALE_REVISION");
      if (!preferences.confirmed) {
        preferences = { ...preferences, confirmed: true };
        recalculate();
      }
      return Response.json(preferences);
    }
    if (path === "/api/procurements/proc-1/hea/evaluations" && method === "POST") {
      if (!preferences.confirmed) return refuse(422, "PREFERENCES_REQUIRED");
      const selected = (body.documents as { document_id: string; expected_revision: number }[]).map(
        (s) => documents.find((d) => d.id === s.document_id)!,
      );
      const { evaluation, created } = calculate(selected);
      return Response.json(evaluation, { status: created ? 201 : 200 });
    }
    const exports = /^\/api\/procurements\/proc-1\/hea\/evaluations\/([^/]+)\/exports$/.exec(path);
    if (exports) return new Response(null, { status: 204 });
    const confirm =
      /^\/api\/procurements\/proc-1\/documents\/([^/]+)\/review(\/confirmation)?$/.exec(path);
    if (confirm) {
      const doc = documents.find((d) => d.id === confirm[1])!;
      if (method === "POST" && doc.review.status !== "CONFIRMED") {
        doc.review.status = "CONFIRMED";
        recalculate();
      }
      return Response.json(method === "GET" ? doc.review : doc);
    }
    const removal = /^\/api\/procurements\/proc-1\/documents\/([^/]+)$/.exec(path);
    if (removal && method === "DELETE") {
      const doc = documents.find((d) => d.id === removal[1])!;
      doc.removed_at = "2026-11-23T05:00:00Z";
      recalculate();
      return Response.json(doc);
    }
    return refuse(404, "RESOURCE_NOT_FOUND");
  });
  return {
    request,
    commands,
    bodies,
    evaluations,
    documents,
    state,
    setPreferences: (p: typeof preferences) => (preferences = p),
  };
}

function connect(
  backend: ReturnType<typeof fakeBackend>,
  onLoadProblem?: (message: string) => void,
  seeStore?: (store: LocalStore) => void,
) {
  /** Hands the test the store, for records only the browser keeps in this runtime. */
  const storeOf: ServerModule = {
    connect: (services, { store }) => {
      seeStore?.(store);
      return services;
    },
  };
  const server = createServerRuntime({
    client: createHttpClient({ request: backend.request }),
    modules: [procurementServerModule, documentsServerModule(), heaServerModule, storeOf],
    onLoadProblem,
  });
  const { runtime } = server;
  const hea = createHEAUseCases(
    runtime.hea.gateway,
    async () => {},
    runtime.hea.calculator,
    runtime.hea.scenarios,
    runtime.hea.report,
  );
  const documents = createDocumentsUseCases({
    gateway: runtime.documents.gateway,
    processing: runtime.processing,
    prices: runtime.priceDeviation.gateway,
  });
  return { ...server, hea, documents };
}

const heaResults = (app: ReturnType<typeof connect>) =>
  app.runtime.evaluations.queries.getSnapshot().snapshots.filter((s) => s.module === "HEA");
const procurementOf = (app: ReturnType<typeof connect>) =>
  app.runtime.procurement.queries.getSnapshot().procurements[0];

describe("HEA in the server runtime", () => {
  it("saves and confirms Preferensi on the server, which calculates from confirmed Form A5", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await app.reload();
    expect(procurementOf(app)).toMatchObject({ preferenceRevision: 0, preferenceConfirmed: false });
    expect(procurementOf(app).preferences).toBeUndefined();

    const shown = await app.hea.evaluateWithPreferences({
      procurementId: "proc-1",
      preferences: { preferensi_barang: "0.25", preferensi_jasa: "0.075" },
      expectedRevision: 0,
      documentIds: ["doc-satu"],
    });

    expect(backend.commands).toEqual([
      "PUT /api/procurements/proc-1/hea/preferences",
      // Confirming brings HEA up to date on the server, in the same request.
      "POST /api/procurements/proc-1/hea/preferences/confirmation",
      // The page then asks for the Form A5 it selected: the same inputs, the same result.
      "POST /api/procurements/proc-1/hea/evaluations",
    ]);
    expect(backend.bodies[2]).toEqual({
      expected_preferences_revision: 1,
      documents: [{ document_id: "doc-satu", expected_revision: 2 }],
    });
    expect(backend.evaluations).toHaveLength(1);
    expect(shown.id).toBe("eval-1");
    expect(procurementOf(app)).toMatchObject({
      preferences: { preferensi_barang: "0.25", preferensi_jasa: "0.075" },
      preferenceRevision: 1,
      preferenceConfirmed: true,
    });
    // Nothing is calculated in the browser: the one HEA result is the server's.
    expect(heaResults(app).map((s) => s.id)).toEqual(["eval-1"]);
    expect(heaResults(app)[0]).toMatchObject({
      status: "PARTIAL",
      excluded: ["PT Dua"],
      actor: { accountId: "acc-dewi", name: "Dewi Evaluator" },
    });
  });

  it("sends only the command when a Form A5 is confirmed or removed or a Vendor is added", async () => {
    const backend = fakeBackend();
    backend.setPreferences({
      procurement_id: "proc-1",
      revision: 1,
      preferensi_barang: "0.25",
      preferensi_jasa: "0.075",
      confirmed: true,
    });
    const app = connect(backend);
    await app.reload();
    const dua = app.runtime.documents.queries
      .getSnapshot()
      .documents.find((d) => d.id === "doc-dua")!;
    await app.documents.confirmReview(dua, true);
    // The server brought HEA up to date with the confirmation; the reload after it shows that.
    expect(backend.commands).toEqual([
      "POST /api/procurements/proc-1/documents/doc-dua/review/confirmation",
    ]);
    expect(heaResults(app)[0]).toMatchObject({ status: "COMPLETE", excluded: [] });

    await app.runtime.procurement.gateway.addVendor("proc-1", "PT Tiga");
    expect(backend.commands.at(-1)).toBe("POST /api/procurements/proc-1/vendors");
    expect(heaResults(app)[0]).toMatchObject({ status: "PARTIAL", excluded: ["PT Tiga"] });

    await app.runtime.documents.gateway.removeVendorDocument("proc-1", "doc-dua", 2);
    expect(backend.commands.at(-1)).toBe("DELETE /api/procurements/proc-1/documents/doc-dua");
    expect(heaResults(app)[0]).toMatchObject({
      status: "PARTIAL",
      excluded: ["PT Dua", "PT Tiga"],
    });
    expect(heaResults(app).map((s) => s.id)).toEqual(["eval-3", "eval-2", "eval-1"]);
    expect(backend.commands.filter((c) => c.endsWith("/hea/evaluations"))).toEqual([]);
  });

  it("says so when the reload after a saved command fails, then catches up", async () => {
    const backend = fakeBackend();
    backend.setPreferences({
      procurement_id: "proc-1",
      revision: 1,
      preferensi_barang: "0.25",
      preferensi_jasa: "0.075",
      confirmed: true,
    });
    const problems: string[] = [];
    const app = connect(backend, (message) => problems.push(message));
    await app.reload();
    const dua = app.runtime.documents.queries
      .getSnapshot()
      .documents.find((d) => d.id === "doc-dua")!;
    backend.state.offline = true;
    // The confirmation was saved with its result; only reading them back failed.
    await expect(app.documents.confirmReview(dua, true)).resolves.toBeDefined();
    expect(backend.evaluations.map((e) => e.status)).toEqual(["COMPLETE"]);
    expect(heaResults(app)).toEqual([]);
    expect(problems).toEqual([
      "Server PRISM tidak dapat dihubungi. Periksa koneksi lalu coba lagi.",
    ]);

    backend.state.offline = false;
    await app.reload();
    expect(heaResults(app).map((s) => s.id)).toEqual(["eval-1"]);
    expect(problems).toHaveLength(1);
  });

  it("calculates nothing in the browser when a document kept in the browser is removed", async () => {
    const backend = fakeBackend();
    backend.setPreferences({
      procurement_id: "proc-1",
      revision: 1,
      preferensi_barang: "0.25",
      preferensi_jasa: "0.075",
      confirmed: true,
    });
    let store!: LocalStore;
    const app = connect(backend, undefined, (s) => (store = s));
    await app.reload();
    await app.hea.evaluateHEA("proc-1", ["doc-satu"]);
    // A Rincian Penawaran still lives in the browser in this runtime.
    store.transaction(() => {
      store.state.documents.push(
        toLocalDocument({
          id: "offer-1",
          procurementId: "proc-1",
          vendorId: "v-satu",
          sourceId: "offer-source",
          name: "Penawaran PT Satu.xlsx",
          kind: "OFFER",
          uploadedAt: "2026-11-23T04:00:00Z",
          revision: 1,
          status: "CONFIRMED",
          warnings: [],
          acknowledged: true,
          sources: [],
          groups: [],
          pairs: [],
          published: false,
        }),
      );
      store.emit();
    });
    await app.runtime.documents.gateway.removeVendorDocument("proc-1", "offer-1", 1);
    expect(store.state.documents.find((d) => d.id === "offer-1")?.removedAt).toBeDefined();
    // The latest result stays the server's; HEA is never calculated in the browser here.
    expect(heaResults(app).map((s) => s.id)).toEqual(["eval-1"]);
  });

  it("does not calculate without confirmed Preferensi", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await app.reload();
    await app.runtime.procurement.gateway.addVendor("proc-1", "PT Tiga");
    expect(backend.commands).toEqual(["POST /api/procurements/proc-1/vendors"]);
    await expect(app.hea.evaluateHEA("proc-1", ["doc-satu"])).rejects.toThrow(
      "Konfirmasi preferensi sebelum evaluasi.",
    );
  });

  it("shows another Akun's result with who calculated it after a reload", async () => {
    const backend = fakeBackend();
    backend.setPreferences({
      procurement_id: "proc-1",
      revision: 1,
      preferensi_barang: "0.25",
      preferensi_jasa: "0.075",
      confirmed: true,
    });
    backend.state.account = RAKA;
    const first = connect(backend);
    await first.reload();
    await first.hea.evaluateHEA("proc-1", ["doc-satu"]);
    const second = connect(backend);
    await second.reload();
    const [shown] = heaResults(second);
    expect(shown.actor).toEqual({ accountId: "acc-raka", name: "Raka Evaluator" });
    expect(shown.inputs).toMatchObject({
      procurement: { preferenceRevision: 1, preferences: { preferensi_barang: "0.25" } },
      documents: [{ id: "doc-satu", vendorId: "v-satu", kind: "FORM_A5", status: "CONFIRMED" }],
    });
  });

  it("refuses Preferensi saved on an old revision with the page's words", async () => {
    const backend = fakeBackend();
    const app = connect(backend);
    await app.reload();
    backend.setPreferences({
      procurement_id: "proc-1",
      revision: 1,
      preferensi_barang: "0.1",
      preferensi_jasa: "0.1",
      confirmed: false,
    });
    await expect(
      app.runtime.hea.gateway.setPreferences(
        "proc-1",
        { preferensi_barang: "0.2", preferensi_jasa: "0.1" },
        0,
      ),
    ).rejects.toMatchObject({
      code: "STALE_REVISION",
      message: "Data telah berubah. Buka kembali versi terbaru.",
    });
    // The refusal reloads, so the page now holds the version that won.
    expect(procurementOf(app)).toMatchObject({ preferenceRevision: 1 });
    await expect(
      app.runtime.hea.gateway.setPreferences(
        "proc-1",
        { preferensi_barang: "1.5", preferensi_jasa: "0.1" },
        1,
      ),
    ).rejects.toThrow("Persentase harus berupa rasio 0 hingga 1.");
  });

  it("opens What-if from the latest complete server result, never from a partial one", async () => {
    const backend = fakeBackend();
    backend.setPreferences({
      procurement_id: "proc-1",
      revision: 1,
      preferensi_barang: "0.25",
      preferensi_jasa: "0.075",
      confirmed: true,
    });
    const app = connect(backend);
    await app.reload();
    await app.hea.evaluateHEA("proc-1", ["doc-satu"]);
    const snapshots = () => app.runtime.evaluations.queries.getSnapshot().snapshots;
    expect(app.hea.whatIf.open(snapshots(), "proc-1")).toEqual({ status: "partial" });

    const dua = app.runtime.documents.queries
      .getSnapshot()
      .documents.find((d) => d.id === "doc-dua")!;
    await app.documents.confirmReview(dua, true);
    const opened = app.hea.whatIf.open(snapshots(), "proc-1");
    expect(opened.status).toBe("ready");
    if (opened.status !== "ready") return;
    expect(opened.workspace.titikAwal.id).toBe("eval-2");
    expect(opened.workspace.preferences).toEqual({ goods: "0.25", services: "0.075" });
    // In the order of the server's result.
    expect(opened.workspace.vendors.map((v) => v.id)).toEqual(["v-satu", "v-dua"]);
  });

  it("notes an export of a server result on the server", async () => {
    const backend = fakeBackend();
    backend.setPreferences({
      procurement_id: "proc-1",
      revision: 1,
      preferensi_barang: "0.25",
      preferensi_jasa: "0.075",
      confirmed: true,
    });
    const app = connect(backend);
    await app.reload();
    const shown = await app.hea.evaluateHEA("proc-1", ["doc-satu"]);
    await app.runtime.evaluations.gateway.recordExport(shown.id);
    expect(backend.commands.at(-1)).toBe(
      "POST /api/procurements/proc-1/hea/evaluations/eval-1/exports",
    );
    // The Excel report goes without a body; a Berita Acara names its kind.
    expect(backend.bodies.at(-1)).toEqual({});
    await app.runtime.evaluations.gateway.recordExport(shown.id, "BERITA_ACARA");
    expect(backend.commands.at(-1)).toBe(
      "POST /api/procurements/proc-1/hea/evaluations/eval-1/exports",
    );
    expect(backend.bodies.at(-1)).toEqual({ kind: "BERITA_ACARA" });
  });
});

describe("a Hasil Evaluasi as the server sends it", () => {
  const review = {
    revision: 2,
    status: "CONFIRMED",
    values: FIGURES.satu,
    komponen_biaya: null,
    warnings: [{ id: "w1", message: "Sub jumlah berbeda Rp9." }],
    verified_issue_ids: ["w1"],
  };
  const wire = () =>
    result(
      "eval-9",
      "proc-1",
      [{ id: "doc-satu", vendor_id: "v-satu", vendor_name: "PT Satu", review }],
      ["PT Dua"],
      { revision: 3, preferensi_barang: "0.25", preferensi_jasa: "0.075" },
    );

  it("reads into the result the Leaderboard, reports and What-if use", () => {
    const read: Snapshot = readEvaluation(wire());
    expect(read).toEqual({
      id: "eval-9",
      procurementId: "proc-1",
      module: "HEA",
      createdAt: "2026-11-23T03:00:00+00:00",
      status: "PARTIAL",
      rows: [
        {
          vendorId: "v-satu",
          vendorName: "PT Satu",
          rank: 1,
          hea: "1282.2384034519956850053937432578209277238403451996",
          calculation: {
            total: "1400",
            tkdnCombined: "0.47142857142857142857142857142857142857142857142857",
            kpb: "0.125",
            kpj: "0.03",
            heGoods: "888.88888888888888888888888888888888888888888888889",
            heServices: "388.34951456310679611650485436893203883495145631068",
            heCombined: "1277.2384034519956850053937432578209277238403451996",
          },
          source: "PT Satu.pdf",
        },
      ],
      excluded: ["PT Dua"],
      inputs: {
        procurement: {
          id: "proc-1",
          name: "Pengecatan Tangki",
          number: "PRC-1",
          preferences: { preferensi_barang: "0.25", preferensi_jasa: "0.075" },
          preferenceRevision: 3,
          preferenceConfirmed: true,
        },
        documents: [
          {
            id: "doc-satu",
            procurementId: "proc-1",
            vendorId: "v-satu",
            kind: "FORM_A5",
            name: "PT Satu.pdf",
            sha256: HASH,
            status: "CONFIRMED",
            revision: 2,
            reviewed: FIGURES.satu,
            warnings: ["Sub jumlah berbeda Rp9."],
            acknowledged: true,
          },
        ],
      },
      policy:
        "Kebijakan evaluasi provisional; TKDN barang ≥ 25%, jasa ≥ 30%; preferensi dikonfirmasi evaluator.",
      actor: { accountId: "acc-dewi", name: "Dewi Evaluator" },
    });
  });

  it("refuses an answer outside the contract", () => {
    const exponent = wire();
    exponent.results[0].hea = "1.2E+3";
    expect(() => readEvaluation(exponent)).toThrow();
    const unconfirmed = wire();
    unconfirmed.snapshot.documents[0].review = { ...review, status: "REVIEW_REQUIRED" };
    expect(() => readEvaluation(unconfirmed)).toThrow();
    const orphan = wire();
    orphan.results[0].document_id = "doc-lain";
    expect(() => readEvaluation(orphan)).toThrow();
  });
});
