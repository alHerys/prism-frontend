import type { Procurement } from "../../procurement/domain/models";
import type { Snapshot } from "../domain/models";
const labels: Record<string, string> = {
  vendorId: "Identitas vendor",
  vendorName: "Vendor",
  rank: "Peringkat",
  description: "Uraian",
  category: "Kategori",
  unit: "Satuan",
  offer: "Harga penawaran (Rp)",
  oe: "Harga OE (Rp)",
  deviation: "Selisih relatif terhadap OE (desimal)",
  percentageAgainstOE: "Persentase terhadap OE",
  classification: "Klasifikasi",
  hea: "HEA (Rp)",
  calculation: "Rincian perhitungan (presisi penuh)",
  source: "Sumber",
  hpb: "Harga penawaran barang (Rp)",
  hpj: "Harga penawaran jasa (Rp)",
  knb: "Komponen bukan biaya (Rp)",
  tkdn_barang: "TKDN barang",
  tkdn_jasa: "TKDN jasa",
  preferensi_barang: "Preferensi barang",
  preferensi_jasa: "Preferensi jasa",
  id: "Identitas",
  procurementId: "Identitas pengadaan",
  name: "Nama",
  kind: "Jenis dokumen",
  fixtureId: "Referensi berkas",
  uploadedAt: "Waktu unggah",
  revision: "Revisi",
  status: "Status",
  candidate: "Nilai awal",
  reviewed: "Nilai review",
  komponen_biaya: "Komponen Biaya",
  warnings: "Peringatan",
  acknowledged: "Peringatan ditinjau",
  sources: "Bukti sumber",
  field: "Komponen",
  location: "Lokasi",
  quote: "Cuplikan sumber",
  groups: "Kelompok harga tersedia",
  selectedGroup: "Kelompok harga terpilih",
  pairs: "Pasangan item",
  matched: "Pasangan sesuai",
  confirmed: "Terkonfirmasi",
  functionName: "Fungsi",
  period: "Periode",
  published: "Dipublikasikan",
  preferences: "Preferensi",
  documents: "Dokumen",
  values: "Nilai",
  oeDocument: "Dokumen OE",
  offerDocument: "Dokumen penawaran",
  min: "Minimum (Rp)",
  max: "Maksimum (Rp)",
  median: "Median (Rp)",
  statistics: "Statistik harga",
  items: "Referensi item",
  price: "Harga satuan (Rp)",
  documentName: "Dokumen sumber",
  comparable: "Sebanding",
  selected: "Terpilih",
  createdAt: "Waktu",
  referenceIds: "Identitas referensi",
  references: "Referensi historis",
};
// Inside a Form A5 Komponen Biaya table; `total` means Biaya Total only there.
const costLabels: Record<string, string> = {
  name: "Nama",
  goods: "Barang",
  services: "Jasa",
  printed: "Total tercetak",
  combined: "Jumlah barang dan jasa",
  offerTotal: "Jumlah Nilai Penawaran (Rp)",
  domestic: "Biaya Dalam Negeri (Rp)",
  foreign: "Biaya Luar Negeri (Rp)",
  total: "Biaya Total (Rp)",
};
const displayValues: Record<string, string> = {
  MATERIAL: "Material",
  SERVICE: "Jasa",
  TIMPANG: "Timpang",
  TIDAK_TIMPANG: "Tidak timpang",
  FORM_A5: "Form A5",
  OE: "OE",
  OFFER: "Penawaran",
  HISTORICAL_OE: "OE historis",
  CONFIRMED: "Terkonfirmasi",
  REVIEW_REQUIRED: "Perlu ditinjau",
  COMPLETE: "Lengkap",
  PARTIAL: "Parsial",
};
const percentageFields = new Set([
  "percentageAgainstOE",
  "tkdn_barang",
  "tkdn_jasa",
  "preferensi_barang",
  "preferensi_jasa",
]);
// A representation shift only: the ratio in the snapshot is already authoritative.
// No ratio, difference, financial or classification calculation occurs during export.
export function percentageText(value: string): string {
  const match = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(value);
  if (!match || (!match[2] && !match[3])) return value;
  const fraction = (match[3] || "").padEnd(2, "0");
  const integer = ((match[2] || "0") + fraction.slice(0, 2)).replace(/^0+(?=\d)/, "");
  const tail = fraction.slice(2).replace(/0+$/, "");
  return `${match[1]}${integer}${tail ? "," + tail : ""}%`;
}
// Preserve decimals exactly as supplied by the result snapshot, including full precision.
// Never turn financial strings into JS Numbers or formula cells.
function scalar(value: unknown, field = ""): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "object") return JSON.stringify(value);
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  const text = String(value);
  if (percentageFields.has(field)) return percentageText(text);
  return displayValues[text] || text;
}
function flatten(value: unknown, prefix = "", names = labels): [string, string][] {
  if (value === null || typeof value !== "object") return [[prefix, scalar(value)]];
  return Object.entries(value).flatMap(([key, child]) => {
    const label = Array.isArray(value) ? String(Number(key) + 1) : names[key] || key;
    const path = prefix ? `${prefix} / ${label}` : label;
    return child !== null && typeof child === "object"
      ? flatten(child, path, key === "komponen_biaya" ? costLabels : names)
      : [[path, scalar(child, key)]];
  });
}
export interface AuditSheet {
  name: string;
  headers: string[];
  rows: string[][];
}

export function buildAuditReport(
  snapshot: Snapshot,
  procurement: Pick<Procurement, "name" | "number">,
): AuditSheet[] {
  if (snapshot.module === "PRICE_DEVIATION") return [];
  const module = snapshot.module === "HEA" ? "Harga Evaluasi Akhir" : "Bank Data OE";
  const sheets: AuditSheet[] = [];
  function sheet(name: string, headers: string[], rows: string[][]) {
    sheets.push({ name, headers, rows });
  }
  sheet(
    "Keterangan",
    ["Informasi", "Nilai"],
    [
      ["Pengadaan", procurement.name],
      ["Nomor pengadaan", procurement.number],
      ["Modul", module],
      ["Identitas hasil", snapshot.id],
      [
        "Waktu evaluasi",
        new Intl.DateTimeFormat("id-ID", {
          dateStyle: "long",
          timeStyle: "short",
          timeZone: "Asia/Jakarta",
        }).format(new Date(snapshot.createdAt)),
      ],
      ["Kebijakan", snapshot.policy],
      ["Status", snapshot.status === "COMPLETE" ? "Lengkap" : "Parsial"],
      ["Catatan", "Hasil mendukung pemeriksaan evaluator; tidak menetapkan pemenang pengadaan."],
    ],
  );
  const inputs = snapshot.inputs as
    | {
        statistics?: {
          min?: string;
          median?: string;
          max?: string;
          unit?: string;
        };
      }
    | undefined;
  const statistics = snapshot.module === "BANK" ? inputs?.statistics : undefined;
  sheet(
    "Ringkasan",
    ["Informasi", "Nilai"],
    [
      ["Jumlah hasil", String(snapshot.rows.length)],
      ["Belum dievaluasi", String(snapshot.excluded.length)],
      ...(statistics
        ? [
            ["Minimum (Rp)", statistics.min || ""],
            ["Median (Rp)", statistics.median || ""],
            ["Maksimum (Rp)", statistics.max || ""],
            ["Satuan", statistics.unit || ""],
          ]
        : []),
      ...snapshot.excluded.map((reason, index) => [`Pengecualian ${index + 1}`, reason]),
    ],
  );
  const columns = Array.from(
    new Set(snapshot.rows.flatMap((row) => Object.keys(row).filter((key) => key !== "deviation"))),
  );
  sheet(
    "Rincian",
    columns.length ? columns.map((k) => labels[k] || k) : ["Hasil"],
    snapshot.rows.map((row) => columns.map((k) => scalar(row[k as keyof typeof row], k))),
  );
  sheet(
    "Jejak Sumber",
    ["Input / sumber", "Nilai"],
    [
      ...flatten(snapshot.inputs),
      ...snapshot.rows
        .filter((row) => row.source)
        .map((row, index) => [`Sumber hasil ${index + 1}`, row.source!]),
    ],
  );
  return sheets;
}
