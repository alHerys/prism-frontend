import type { A5Candidate } from "../../modules/documents/domain/intake";
import type { CostComponents, Source } from "../../modules/documents/domain/models";
import type { A5ExtractionPort } from "../../modules/documents/application/intake-ports";
import type { BinarySource } from "../../shared/kernel/binary-source";
import { DomainError } from "../../shared/kernel/validation";
import { validateCostComponents } from "../../modules/documents/domain/cost-components";

const messages: Record<string, string> = {
  PROVIDER_NOT_CONFIGURED:
    "Layanan ekstraksi belum dikonfigurasi. API key dan model perlu disiapkan di backend.",
  PROVIDER_UNAVAILABLE: "Layanan ekstraksi sedang tidak tersedia. Coba lagi nanti.",
  INVALID_EXTRACTION:
    "Hasil ekstraksi tidak valid. Coba ulangi atau tambahkan vendor secara manual.",
  DOCUMENT_TOO_LARGE: "Ukuran PDF maksimal 10 MiB.",
};
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid response");
  return value as Record<string, unknown>;
}
/** One figure as the backend reports it: decimal string, quote and page, each possibly null. */
function evidence(value: unknown, ratio = false) {
  const field = object(value);
  if (
    field.value !== null &&
    (typeof field.value !== "string" ||
      !/^[0-9]{1,24}(\.[0-9]{1,12})?$/.test(field.value) ||
      (ratio && Number(field.value) > 1))
  )
    throw new Error("Invalid value");
  if (field.quote !== null && (typeof field.quote !== "string" || field.quote.length > 500))
    throw new Error("Invalid evidence");
  if (
    field.page !== null &&
    (!Number.isInteger(field.page) || Number(field.page) < 1 || Number(field.page) > 500)
  )
    throw new Error("Invalid page");
  return {
    value: field.value as string | null,
    quote: (field.quote as string | null) ?? "",
    location: field.page ? `Halaman ${field.page}` : "Lokasi perlu diperiksa",
  };
}
/** Reads the Komponen Biaya table; a figure without a value makes the table unreadable. */
function readCostComponents(data: unknown): { table: CostComponents; sources: Source[] } {
  const raw = object(data),
    printed = object(raw.printed),
    sources: Source[] = [];
  const figure = (value: unknown, path: string) => {
    const read = evidence(value);
    if (read.value === null) throw new Error("Missing figure");
    sources.push({ field: `komponen_biaya.${path}`, location: read.location, quote: read.quote });
    return read.value;
  };
  const figures = (value: unknown, path: string) => {
    const line = object(value);
    return {
      domestic: figure(line.domestic, `${path}.domestic`),
      foreign: figure(line.foreign, `${path}.foreign`),
      total: figure(line.total, `${path}.total`),
    };
  };
  const lines = (value: unknown, group: string) => {
    if (!Array.isArray(value)) throw new Error("Invalid lines");
    return value.map((line, index) => {
      const name = object(line).name;
      // Line breaks may come from a printed cell; other control characters break exports.
      if (
        typeof name !== "string" ||
        name.length > 200 ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(name)
      )
        throw new Error("Invalid name");
      return { name, ...figures(line, `${group}.${index}`) };
    });
  };
  const table: CostComponents = {
    goods: lines(raw.goods, "goods"),
    services: lines(raw.services, "services"),
    printed: {
      goods: figures(printed.goods, "printed.goods"),
      services: figures(printed.services, "printed.services"),
      combined: figures(printed.combined, "printed.combined"),
      offerTotal: figure(printed.offer_total, "printed.offerTotal"),
    },
  };
  if (!table.goods.length && !table.services.length) throw new Error("No lines");
  validateCostComponents(table);
  return { table, sources };
}
export function readCandidate(data: unknown): A5Candidate {
  const root = object(data);
  if (typeof root.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(root.sha256))
    throw new Error("Invalid source hash");
  if (!Array.isArray(root.warnings) || root.warnings.some((w) => typeof w !== "string"))
    throw new Error("Invalid warnings");
  return { sha256: root.sha256, ...readA5Candidate(root.candidate, root.warnings as string[]) };
}
/** One Form A5 candidate: vendor identity, the five figures, and the optional table. */
export function readA5Candidate(
  data: unknown,
  readWarnings: readonly string[] = [],
): Omit<A5Candidate, "sha256"> {
  const c = object(data);
  if (c.vendor_name !== null && (typeof c.vendor_name !== "string" || c.vendor_name.length > 200))
    throw new Error("Invalid identity");
  if (
    c.vendor_quote !== null &&
    (typeof c.vendor_quote !== "string" || c.vendor_quote.length > 500)
  )
    throw new Error("Invalid identity evidence");
  const values = {} as A5Candidate["values"];
  const sources: A5Candidate["sources"] = [];
  for (const key of ["hpb", "hpj", "knb", "tkdn_barang", "tkdn_jasa"] as const) {
    const read = evidence(c[key], key.startsWith("tkdn"));
    values[key] = read.value ?? "";
    sources.push({ field: key, location: read.location, quote: read.quote });
  }
  sources.push({
    field: "vendor_name",
    location: "Identitas vendor pada Form A5",
    quote: (c.vendor_quote as string | null) ?? "",
  });
  const warnings = [...readWarnings];
  // A table not shaped like Form A5 is dropped; review continues with the five figures.
  if (c.komponen_biaya !== undefined && c.komponen_biaya !== null)
    try {
      const read = readCostComponents(c.komponen_biaya);
      values.komponen_biaya = read.table;
      sources.push(...read.sources);
    } catch {
      warnings.push("Tabel Komponen Biaya belum dapat dibaca; periksa Form A5.");
    }
  return {
    vendorName: (c.vendor_name as string | null) ?? "",
    values,
    sources,
    warnings,
  };
}
export function createA5Intelligence(baseUrl = "/api", request = fetch): A5ExtractionPort {
  const controllers = new Map<string, AbortController>();
  return {
    cancel: (requestId) => controllers.get(requestId)?.abort(),
    extract: async (file: BinarySource, requestId: string) => {
      const controller = new AbortController();
      controllers.set(requestId, controller);
      let timedOut = false;
      const timeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 60000);
      try {
        const bytes = await file.arrayBuffer();
        if (controller.signal.aborted) throw new Error("Cancelled");
        const response = await request(`${baseUrl.replace(/\/$/, "")}/form-a5/extractions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/pdf",
            "X-Document-Filename": encodeURIComponent(file.name),
          },
          body: bytes,
          signal: controller.signal,
        });
        if (!response.ok) {
          const error = object(await response.json().catch(() => ({})));
          const code = error.error ? object(error.error).code : "";
          throw new DomainError(
            "EXTRACTION_FAILED",
            messages[String(code)] ?? "PDF belum dapat dibaca. Periksa berkas lalu coba lagi.",
          );
        }
        const raw: unknown = await response.json().catch(() => {
          throw new DomainError("INVALID_EXTRACTION", "Hasil ekstraksi tidak valid. Coba lagi.");
        });
        try {
          return readCandidate(raw);
        } catch {
          throw new DomainError(
            "INVALID_EXTRACTION",
            "Hasil ekstraksi tidak valid. Coba lagi atau gunakan tambah vendor manual.",
          );
        }
      } catch (error) {
        if (error instanceof DomainError) throw error;
        throw new DomainError(
          "EXTRACTION_FAILED",
          timedOut
            ? "Pembacaan PDF melewati batas waktu. Coba lagi."
            : "Ekstraksi belum berhasil. Pastikan backend aktif lalu coba lagi.",
        );
      } finally {
        clearTimeout(timeout);
        controllers.delete(requestId);
      }
    },
  };
}
