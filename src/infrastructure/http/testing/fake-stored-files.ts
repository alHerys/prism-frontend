import { createHash } from "node:crypto";

/**
 * The stored uploads of PRISM's API (data-contracts §23.1–23.2), kept in memory, for fake
 * backends in tests. `handle` answers `/api/stored-files…` and nothing else; `fileOf` gives the
 * bytes of a whole upload, as a step that names it (`stored_file`) reads them.
 */
export function fakeStoredFiles() {
  interface Upload {
    id: string;
    kind: string;
    byteSize: number;
    sha256: string;
    partSize: number;
    partCount: number;
    parts: Map<number, Buffer>;
    file?: Buffer;
  }
  const uploads = new Map<string, Upload>();
  let sequence = 0;
  const state = {
    /** Called before a part is taken, as a sweep or another tab might act meanwhile. */
    beforePart: undefined as ((id: string, number: number) => void) | undefined,
    /** The checks of the whole file refuse it so. */
    refuseWhole: undefined as { status: number; code: string } | undefined,
  };
  const refuse = (status: number, code: string) =>
    Response.json({ error: { code, message: "rejected", issues: [] } }, { status });
  const answer = (upload: Upload) =>
    Response.json({
      id: upload.id,
      kind: upload.kind,
      byte_size: upload.byteSize,
      sha256: upload.sha256,
      part_size: upload.partSize,
      part_count: upload.partCount,
      status: upload.file ? "COMPLETE" : "RECEIVING",
      parts: upload.file
        ? Array.from({ length: upload.partCount }, (_, i) => i + 1)
        : [...upload.parts.keys()].sort((a, b) => a - b),
    });
  function handle(url: string, init: RequestInit): Response | undefined {
    const path = url.split("?")[0];
    const method = init.method ?? "GET";
    if (path === "/api/stored-files" && method === "POST") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      const same = [...uploads.values()].find(
        (u) =>
          u.kind === body.kind &&
          u.sha256 === body.sha256 &&
          u.byteSize === body.byte_size &&
          (u.file || u.partSize === body.part_size),
      );
      if (same) return answer(same);
      const upload: Upload = {
        id: `upload-${++sequence}`,
        kind: body.kind as string,
        byteSize: body.byte_size as number,
        sha256: body.sha256 as string,
        partSize: body.part_size as number,
        partCount: Math.ceil((body.byte_size as number) / (body.part_size as number)),
        parts: new Map(),
      };
      uploads.set(upload.id, upload);
      return answer(upload);
    }
    const part = /^\/api\/stored-files\/([^/]+)\/parts\/(\d+)$/.exec(path);
    if (part && method === "PUT") {
      const number = Number(part[2]);
      state.beforePart?.(part[1], number);
      const upload = uploads.get(part[1]);
      if (!upload) return refuse(404, "RESOURCE_NOT_FOUND");
      if (upload.file) return answer(upload);
      upload.parts.set(number, Buffer.from(init.body as ArrayBuffer));
      if (upload.parts.size === upload.partCount) {
        const whole = Buffer.concat(
          Array.from({ length: upload.partCount }, (_, i) => upload.parts.get(i + 1)!),
        );
        upload.parts.clear();
        if (state.refuseWhole) {
          uploads.delete(upload.id);
          return refuse(state.refuseWhole.status, state.refuseWhole.code);
        }
        if (createHash("sha256").update(whole).digest("hex") !== upload.sha256)
          return refuse(422, "UPLOAD_MISMATCH");
        upload.file = whole;
      }
      return answer(upload);
    }
    const one = /^\/api\/stored-files\/([^/]+)$/.exec(path);
    if (one && method === "GET") {
      const upload = uploads.get(one[1]);
      return upload ? answer(upload) : refuse(404, "RESOURCE_NOT_FOUND");
    }
    return undefined;
  }
  return {
    handle,
    get beforePart() {
      return state.beforePart;
    },
    set beforePart(value) {
      state.beforePart = value;
    },
    get refuseWhole() {
      return state.refuseWhole;
    },
    set refuseWhole(value) {
      state.refuseWhole = value;
    },
    /** The whole file of an upload; nothing when it is unknown, swept or still receiving. */
    fileOf: (id: string) => uploads.get(id)?.file,
    /** Every whole upload. */
    files: () => [...uploads.values()].flatMap((u) => (u.file ? [{ id: u.id, file: u.file }] : [])),
    /** Deletes an upload, as the server's sweep does. */
    sweep: (id: string) => {
      uploads.delete(id);
    },
    /**
     * The refusal or bytes of a step naming `stored_file`, as §23.5 says: unknown → 404
     * `STORED_FILE_NOT_FOUND`, receiving → 409 `STORED_FILE_INCOMPLETE`, another SHA-256 → 409.
     */
    take(named: unknown): Buffer | Response {
      const ref = named as { id?: string; sha256?: string } | undefined;
      const upload = ref?.id ? uploads.get(ref.id) : undefined;
      if (!upload) return refuse(404, "STORED_FILE_NOT_FOUND");
      if (!upload.file) return refuse(409, "STORED_FILE_INCOMPLETE");
      if (upload.sha256 !== ref?.sha256) return refuse(409, "STORED_FILE_MISMATCH");
      return upload.file;
    },
  };
}
export type FakeStoredFiles = ReturnType<typeof fakeStoredFiles>;
