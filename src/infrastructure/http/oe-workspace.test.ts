import { describe, expect, it, vi } from "vitest";
import { createHttpClient } from "./client";
import { createServerRuntime } from "./runtime";
import { procurementServerModule } from "./procurement";
import { oeWorkspaceServerModule } from "./oe-workspace";
import { createTestApplication } from "../../testing/application";
import type { OeNode } from "../../modules/historical-prices/domain/oe-workspace";
import { fakeStoredFiles } from "./testing/fake-stored-files";

const ACTOR = { account_id: "acc-dewi", name: "Dewi Evaluator" };
const AT = "2026-11-28T01:00:00+00:00";

const error = (status: number, code: string) =>
  Response.json({ error: { code, message: "rejected", issues: [] } }, { status });

const painting: OeNode = {
  id: "i1",
  kind: "item",
  description: "Pengecatan dinding pos jaga",
  quantity: "12",
  unit: "m²",
  children: [],
};
const cleaning: OeNode = {
  id: "i2",
  kind: "item",
  description: "Pembersihan area kerja",
  quantity: "1",
  unit: "Ls",
  typed: { material: "0", service: "750000" },
  children: [],
};
const group = (children: OeNode[]): OeNode => ({
  id: "g1",
  kind: "group",
  description: "PEKERJAAN PERSIAPAN",
  children,
});

interface WireDraft {
  status: "DRAFT" | "DONE";
  revision: number;
  tree: unknown[];
  document_id: string | null;
  prices: Record<string, { material: string; service: string }> | null;
}

/** A backend answering as `/api/procurements` and `/api/bank/workspaces` do. */
function fakeBackend() {
  const procurements = ["proc-1", "proc-2", "proc-3"].map((id, index) => ({
    id,
    name: `Pengadaan ${index + 1}`,
    number: `PRC-2026-00${index + 1}`,
    function_name: "HSSE Kalimantan",
    category: "Jasa",
    created_at: AT,
    vendors: [],
    oe_status: "none" as string,
  }));
  const drafts = new Map<string, WireDraft>();
  const state = { refuse: undefined as Response | undefined };
  const answer = (id: string) => {
    const draft = drafts.get(id);
    const status = procurements.find((p) => p.id === id)!.oe_status;
    return {
      procurement_id: id,
      oe_status: status,
      draft:
        draft && (status === "draft" || status === "done")
          ? {
              ...draft,
              created_at: AT,
              created_by: ACTOR,
              updated_at: AT,
              updated_by: ACTOR,
              finished_at: draft.status === "DONE" ? AT : null,
              finished_by: draft.status === "DONE" ? ACTOR : null,
            }
          : null,
    };
  };
  const setStatus = (id: string, status: string) => {
    procurements.find((p) => p.id === id)!.oe_status = status;
  };
  const stored = fakeStoredFiles();
  const request = vi.fn(async (url: string, init: RequestInit): Promise<Response> => {
    const part = stored.handle(url, init);
    if (part) return part;
    if (state.refuse && init.method !== undefined && init.method !== "GET") return state.refuse;
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    if (url === "/api/procurements") return Response.json({ items: procurements });
    if (url === "/api/activities") return Response.json({ items: [] });
    const path =
      /^\/api\/bank\/workspaces\/([^/?]+)(\/completion)?(?:\?expected_revision=(\d+))?$/.exec(url);
    if (!path) return error(404, "NOT_FOUND");
    const id = decodeURIComponent(path[1]);
    const draft = drafts.get(id);
    const known = draft?.status === "DRAFT" ? draft.revision : null;
    if (!init.method || init.method === "GET") return Response.json(answer(id));
    if (init.method === "DELETE") {
      if (!draft) return error(404, "RESOURCE_NOT_FOUND");
      if (Number(path[3]) !== draft.revision) return error(409, "STALE_REVISION");
      drafts.delete(id);
      setStatus(id, "none");
      return Response.json({ oe_status: "none", draft: null });
    }
    if (body.expected_revision !== known) return error(409, "STALE_REVISION");
    if (path[2]) {
      const file = stored.take(body.stored_file);
      if (file instanceof Response) return file;
      drafts.set(id, {
        status: "DONE",
        revision: (draft?.revision ?? 0) + 1,
        tree: body.tree as unknown[],
        document_id: "oe-doc-1",
        prices: body.prices as WireDraft["prices"],
      });
      setStatus(id, "done");
      return Response.json(answer(id));
    }
    const tree = body.tree as unknown[];
    if (!draft && !tree.length) return Response.json(answer(id));
    drafts.set(id, {
      status: "DRAFT",
      revision: (draft?.revision ?? 0) + 1,
      tree,
      document_id: null,
      prices: null,
    });
    setStatus(id, "draft");
    return Response.json(answer(id));
  });
  return { procurements, drafts, request, state, setStatus, stored };
}

function connect(backend: ReturnType<typeof fakeBackend>) {
  const connected = createServerRuntime({
    client: createHttpClient({ request: backend.request }),
    modules: [procurementServerModule, oeWorkspaceServerModule],
  });
  const app = createTestApplication(connected.runtime);
  const drafts = () => connected.runtime.historicalPrices.queries.getSnapshot().workspaceDrafts;
  return { ...connected, app, drafts };
}
const calls = (backend: ReturnType<typeof fakeBackend>) =>
  backend.request.mock.calls.map(([url, init]) => `${init.method ?? "GET"} ${url}`);
const sent = (backend: ReturnType<typeof fakeBackend>, method: string) =>
  backend.request.mock.calls
    .filter(([, init]) => init.method === method)
    .map(([url, init]) => ({ url, body: init.body ? JSON.parse(String(init.body)) : undefined }));

describe("Draft OE Workspace on the server", () => {
  it("starts the Draft with the first work and saves with the server's revision", async () => {
    const backend = fakeBackend();
    const { app, reload, drafts } = connect(backend);
    await reload();
    const commands = app.historicalPrices.commands;
    // An empty tree without a Draft keeps nothing and sends nothing.
    await expect(commands.saveWorkspaceDraft("proc-1", [])).resolves.toBe("none");
    expect(sent(backend, "PUT")).toEqual([]);
    await expect(commands.saveWorkspaceDraft("proc-1", [group([])])).resolves.toBe("draft");
    await commands.saveWorkspaceDraft("proc-1", [group([{ ...painting, description: " Cat " }])]);
    expect(sent(backend, "PUT").map((s) => s.body.expected_revision)).toEqual([null, 1]);
    // The page's own checks run first: the tree goes out trimmed.
    expect(sent(backend, "PUT")[1].body.tree[0].children[0].description).toBe("Cat");
    expect(drafts()).toEqual([
      expect.objectContaining({ procurementId: "proc-1", status: "draft", revision: 2 }),
    ]);
  });

  it("shows the same Draft after the page is reloaded and to another Akun", async () => {
    const backend = fakeBackend();
    const first = connect(backend);
    await first.reload();
    await first.app.historicalPrices.commands.saveWorkspaceDraft("proc-2", [group([painting])]);
    const other = connect(backend);
    await other.reload();
    expect(other.drafts()).toEqual([
      {
        procurementId: "proc-2",
        status: "draft",
        tree: [group([painting])],
        savedAt: AT,
        revision: 1,
      },
    ]);
    // Only the Pengadaan with a Draft or a Selesai OE are asked for their Workspace.
    const asked = calls(backend).filter((c) => c.startsWith("GET /api/bank/workspaces"));
    expect(new Set(asked)).toEqual(new Set(["GET /api/bank/workspaces/proc-2"]));
  });

  it("keeps Pakai acuan mirip of an Item as similar_accepted and reads it back", async () => {
    const backend = fakeBackend();
    const first = connect(backend);
    await first.reload();
    const valve: OeNode = {
      id: "i3",
      kind: "item",
      description: "Katup gerbang 6 inci",
      quantity: "2",
      unit: "bh",
      useSimilar: true,
      children: [],
    };
    await first.app.historicalPrices.commands.saveWorkspaceDraft("proc-1", [
      group([painting, valve]),
    ]);
    // Only an Item that uses its Acuan Mirip says so; a server without the flag keeps the rest.
    expect(sent(backend, "PUT")[0].body.tree[0].children).toEqual([
      painting,
      {
        id: "i3",
        kind: "item",
        description: "Katup gerbang 6 inci",
        quantity: "2",
        unit: "bh",
        similar_accepted: true,
        children: [],
      },
    ]);
    const other = connect(backend);
    await other.reload();
    expect(other.drafts()[0].tree).toEqual([group([painting, valve])]);

    // false, as a server that unset it answers, and no flag at all both mean not used.
    const unused: OeNode = { ...painting, id: "i3", description: "Katup gerbang 6 inci" };
    backend.drafts.get("proc-1")!.tree = [
      { ...group([]), children: [{ ...painting, similar_accepted: false }, unused] },
    ];
    await other.reload();
    expect(other.drafts()[0].tree).toEqual([group([painting, unused])]);
  });

  it("tells a save from another Akun in between, and shows the newer Draft", async () => {
    const backend = fakeBackend();
    const mine = connect(backend);
    const theirs = connect(backend);
    await mine.reload();
    await mine.app.historicalPrices.commands.saveWorkspaceDraft("proc-1", [group([])]);
    await theirs.reload();
    await theirs.app.historicalPrices.commands.saveWorkspaceDraft("proc-1", [group([painting])]);
    await expect(
      mine.app.historicalPrices.commands.saveWorkspaceDraft("proc-1", [group([cleaning])]),
    ).rejects.toMatchObject({
      code: "STALE_REVISION",
      message: "Data telah berubah. Buka kembali versi terbaru.",
    });
    expect(mine.drafts()[0]).toMatchObject({ revision: 2, tree: [group([painting])] });
  });

  it("refuses in the words of the mock runtime", async () => {
    const backend = fakeBackend();
    const { app, reload } = connect(backend);
    await reload();
    const commands = app.historicalPrices.commands;
    backend.state.refuse = error(409, "OE_UPLOADED");
    await expect(commands.saveWorkspaceDraft("proc-1", [group([])])).rejects.toMatchObject({
      code: "OE_UPLOADED",
      message: "OE Pengadaan ini sudah diunggah.",
    });
    backend.state.refuse = error(409, "OE_DONE");
    await expect(commands.saveWorkspaceDraft("proc-1", [group([])])).rejects.toThrow(
      "OE ini sudah selesai.",
    );
    backend.state.refuse = error(422, "INVALID_VALUE");
    await expect(commands.saveWorkspaceDraft("proc-1", [group([])])).rejects.toThrow(
      "Nilai harus berupa angka desimal non-negatif.",
    );
  });

  it("deletes the Draft with its revision; the OE is Belum ada again", async () => {
    const backend = fakeBackend();
    const { app, reload, drafts } = connect(backend);
    await reload();
    const commands = app.historicalPrices.commands;
    await commands.saveWorkspaceDraft("proc-1", [group([])]);
    await commands.saveWorkspaceDraft("proc-1", [group([painting])]);
    await commands.discardWorkspaceDraft("proc-1");
    expect(calls(backend)).toContain("DELETE /api/bank/workspaces/proc-1?expected_revision=2");
    expect(drafts()).toEqual([]);
    expect(backend.procurements[0].oe_status).toBe("none");
  });

  it("finishes the OE in one server command with the written XLSX, and it stays Selesai", async () => {
    const backend = fakeBackend();
    const { app, reload, runtime } = connect(backend);
    await reload();
    const commands = app.historicalPrices.commands;
    const tree = [group([painting, cleaning])];
    const prices = {
      i1: { material: "45000", service: "15000" },
      i2: { material: "0", service: "750000" },
    };
    await commands.saveWorkspaceDraft("proc-3", tree);
    const procurement = runtime.historicalPrices.queries
      .getSnapshot()
      .procurements.find((p) => p.id === "proc-3")!;
    await expect(
      commands.finishOe({ procurement, tree, prices: { i1: prices.i1 } }),
    ).rejects.toThrow("Semua Item Pekerjaan harus punya harga.");
    await expect(commands.finishOe({ procurement, tree, prices })).resolves.toBe("done");
    // Nothing goes through the OE upload: the server keeps the tree, the OE and the Selesai at once.
    expect(calls(backend).filter((c) => c.includes("/spreadsheets"))).toEqual([]);
    const [completion] = sent(backend, "POST").filter((s) => s.url.endsWith("/completion"));
    expect(completion.url).toBe("/api/bank/workspaces/proc-3/completion");
    expect(completion.body).toMatchObject({
      expected_revision: 1,
      tree,
      prices,
      filename: "OE-PRC-2026-003.xlsx",
    });
    expect(completion.body.sheet.rows.length).toBeGreaterThan(0);
    expect(completion.body.sheet.warnings).toEqual([]);
    // The written XLSX went in parts as a stored upload; the command names it.
    expect(completion.body).not.toHaveProperty("content");
    const written = backend.stored.fileOf(completion.body.stored_file.id)!;
    expect(written.subarray(0, 2).toString()).toBe("PK");
    const again = connect(backend);
    await again.reload();
    expect(again.drafts()).toEqual([
      expect.objectContaining({
        procurementId: "proc-3",
        status: "done",
        documentId: "oe-doc-1",
        prices,
      }),
    ]);
  });

  it("tells a written XLSX the server did not get whole in the page's words", async () => {
    const backend = fakeBackend();
    const { app, reload, runtime } = connect(backend);
    await reload();
    const commands = app.historicalPrices.commands;
    const tree = [group([painting])];
    await commands.saveWorkspaceDraft("proc-1", tree);
    const procurement = runtime.historicalPrices.queries.getSnapshot().procurements[0];
    backend.state.refuse = error(409, "STORED_FILE_MISMATCH");
    await expect(
      commands.finishOe({ procurement, tree, prices: { i1: { material: "1", service: "1" } } }),
    ).rejects.toThrow("Berkas belum terkirim utuh. Coba lagi.");
  });

  it("refuses Selesaikan OE as a whole and keeps the Draft as it was", async () => {
    const backend = fakeBackend();
    const { app, reload, runtime, drafts } = connect(backend);
    await reload();
    const commands = app.historicalPrices.commands;
    const tree = [group([painting])];
    await commands.saveWorkspaceDraft("proc-1", tree);
    const procurement = runtime.historicalPrices.queries.getSnapshot().procurements[0];
    backend.state.refuse = error(422, "OE_UNPRICED");
    await expect(
      commands.finishOe({
        procurement,
        tree,
        prices: { i1: { material: "1", service: "1" } },
      }),
    ).rejects.toThrow("Semua Item Pekerjaan harus punya harga.");
    expect(drafts()).toEqual([expect.objectContaining({ status: "draft", revision: 1 })]);
  });
});
