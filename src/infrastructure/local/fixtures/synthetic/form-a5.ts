import type {
  A5Values,
  CostComponent,
  CostComponents,
  PrintedCostTotal,
  Source,
} from "../../../../modules/documents/domain/models";
import { SYNTHETIC_PROCUREMENTS } from "./data";
import type { FormA5Style, SyntheticFormA5, SyntheticProcurement, SyntheticVendor } from "./data";

/** Row labels shared by the PDF and the source quotes of the file registry. */
export const FORM_A5_LABELS = {
  goods: "Barang",
  services: "Jasa",
  goodsTotal: "Sub Jumlah I (Barang)",
  servicesTotal: "Sub Jumlah II (Jasa)",
  combined: "Jumlah Biaya Barang + Jasa (I + II)",
  knb: "Komponen Bukan Biaya (KNB)",
  offerTotal: "Jumlah Nilai Penawaran (III + IV)",
  hpb: "Harga Penawaran Barang (HPB)",
  hpj: "Harga Penawaran Jasa (HPJ)",
  tkdnGoods: "TKDN Barang",
  tkdnServices: "TKDN Jasa",
} as const;

const whole = (value: number) => {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`Bukan rupiah bulat: ${value}`);
  return BigInt(value);
};
const text = (value: bigint) => value.toString();

function totalOf(lines: readonly { domestic: number; foreign: number }[]): PrintedCostTotal {
  const domestic = lines.reduce((sum, line) => sum + whole(line.domestic), 0n);
  const foreign = lines.reduce((sum, line) => sum + whole(line.foreign), 0n);
  return { domestic: text(domestic), foreign: text(foreign), total: text(domestic + foreign) };
}

/** The Komponen Biaya table as the Vendor prints it, misprints included. */
export function printedTable(form: SyntheticFormA5): CostComponents | undefined {
  if (!form.components) return undefined;
  const line = ({ name, domestic, foreign }: (typeof form.components.goods)[number]) =>
    ({
      name,
      domestic: text(whole(domestic)),
      foreign: text(whole(foreign)),
      total: text(whole(domestic) + whole(foreign)),
    }) satisfies CostComponent;
  const goods = totalOf(form.components.goods);
  const services = totalOf(form.components.services);
  const combined = totalOf([...form.components.goods, ...form.components.services]);
  const offerTotal = text(BigInt(combined.total) + whole(form.knb));
  const misprint = form.misprint ?? {};
  const override = (printed: string, value: number | undefined) =>
    value === undefined ? printed : text(whole(value));
  return {
    goods: form.components.goods.map(line),
    services: form.components.services.map(line),
    printed: {
      goods,
      services: { ...services, total: override(services.total, misprint.servicesTotal) },
      combined: { ...combined, total: override(combined.total, misprint.combinedTotal) },
      offerTotal: override(offerTotal, misprint.offerTotal),
    },
  };
}

/** HPB, HPJ, TKDN and KNB as printed, plus the table. */
export function printedA5Values(form: SyntheticFormA5): A5Values {
  const table = printedTable(form);
  const figures = table
    ? { hpb: table.printed.goods.total, hpj: table.printed.services.total }
    : {
        hpb: text(whole(form.withoutComponents!.hpb)),
        hpj: text(whole(form.withoutComponents!.hpj)),
      };
  return {
    ...figures,
    knb: text(whole(form.knb)),
    tkdn_barang: form.tkdn.goods,
    tkdn_jasa: form.tkdn.services,
    ...(table ? { komponen_biaya: table } : {}),
  };
}

/** What reading the Form A5 gives: the printed figures, with a misread TKDN where there is one. */
export function formA5Values(form: SyntheticFormA5): A5Values {
  const printed = printedA5Values(form);
  return {
    ...printed,
    tkdn_barang: form.misread?.goods ?? printed.tkdn_barang,
    tkdn_jasa: form.misread?.services ?? printed.tkdn_jasa,
  };
}

/** Jumlah Nilai Penawaran as printed. */
export function printedOfferTotal(form: SyntheticFormA5) {
  const table = printedTable(form);
  if (table) return table.printed.offerTotal;
  const { hpb, hpj } = form.withoutComponents!;
  return text(whole(hpb) + whole(hpj) + whole(form.knb));
}

/** 1,234,567 in the blue style, 1.234.567 otherwise; a zero amount prints as "-". */
export function formatAmount(style: FormA5Style, amount: string) {
  if (!/^\d+$/.test(amount)) throw new Error(`Bukan rupiah bulat: ${amount}`);
  if (BigInt(amount) === 0n) return "-";
  return BigInt(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, style === "blue" ? "," : ".");
}

function hundredths(style: FormA5Style, value: bigint) {
  const digits = value.toString().padStart(3, "0");
  const separator = style === "blue" ? "." : ",";
  return `${digits.slice(0, -2)}${separator}${digits.slice(-2)}%`;
}

/**
 * A printed TKDN ratio as a percent with two decimals: "0.249" → 24.90% or 24,90%. Zero prints
 * as "-", like a zero amount.
 */
export function formatTkdn(style: FormA5Style, ratio: string) {
  const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(ratio);
  if (!match) throw new Error(`TKDN harus tepat empat desimal atau kurang: ${ratio}`);
  const value = BigInt(match[1] + (match[2] ?? "").padEnd(4, "0"));
  return value === 0n ? "-" : hundredths(style, value);
}

/** Biaya Dalam Negeri ÷ Biaya Total of one line, half up to two decimals; "-" without a total. */
export function formatLineTkdn(style: FormA5Style, domestic: string, total: string) {
  const d = BigInt(domestic),
    t = BigInt(total);
  if (t === 0n) return "-";
  return hundredths(style, (d * 20000n + t) / (2n * t));
}

const months = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];
/** "2026-10-09" → "9 Oktober 2026". */
export function formatDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return `${day} ${months[month - 1]} ${year}`;
}

const page = "Halaman 1";

/** Where each of the five figures is printed, in the Vendor's own number format. */
export function formA5Sources(form: SyntheticFormA5): Source[] {
  const values = printedA5Values(form);
  const money = (amount: string) => formatAmount(form.style, amount);
  const percent = (ratio: string) => formatTkdn(form.style, ratio);
  const L = FORM_A5_LABELS;
  const at = (field: string, label: string, quote: string) => ({
    field,
    location: `${page} · ${label}`,
    quote: `${label}: ${quote}`,
  });
  if (!values.komponen_biaya)
    return [
      at("hpb", L.hpb, money(values.hpb)),
      at("hpj", L.hpj, money(values.hpj)),
      at("tkdn_barang", L.tkdnGoods, percent(values.tkdn_barang)),
      at("tkdn_jasa", L.tkdnServices, percent(values.tkdn_jasa)),
      at("knb", L.knb, money(values.knb)),
    ];
  return [
    at("hpb", L.goodsTotal, `Biaya Total ${money(values.hpb)}`),
    at("hpj", L.servicesTotal, `Biaya Total ${money(values.hpj)}`),
    at("tkdn_barang", L.goodsTotal, `% TKDN ${percent(values.tkdn_barang)}`),
    at("tkdn_jasa", L.servicesTotal, `% TKDN ${percent(values.tkdn_jasa)}`),
    at("knb", L.knb, money(values.knb)),
  ];
}

/**
 * One entry of `file-registry.json`: the figures as printed; the generator adds the SHA-256 of the
 * written PDF.
 */
export function formA5RegistryEntry(vendor: SyntheticVendor) {
  const form = vendor.formA5;
  const { hpb, hpj, knb, tkdn_barang, tkdn_jasa } = printedA5Values(form);
  return {
    id: form.fixtureId,
    name: form.fileName,
    path: `/files/${form.fileName}`,
    kind: "FORM_A5" as const,
    scenario: form.withoutComponents
      ? "without-components"
      : form.misprint
        ? "printed-difference"
        : form.misread
          ? "correction"
          : "normal",
    vendorName: vendor.name,
    values: { hpb, hpj, knb, tkdn_barang, tkdn_jasa },
    sources: formA5Sources(form),
    // Printed differences become warnings when the document is read, as for any Form A5.
    warnings: [] as string[],
    groups: [] as string[],
  };
}

/** Every synthetic Form A5 with its Pengadaan and Vendor, in seed order. */
export const syntheticFormsA5 = (
  procurements: readonly SyntheticProcurement[] = SYNTHETIC_PROCUREMENTS,
) =>
  procurements.flatMap((procurement) =>
    procurement.vendors.map((vendor) => ({ procurement, vendor, form: vendor.formA5 })),
  );

/** Reading results of the synthetic Form A5, by fixture id. */
export const SYNTHETIC_A5_FIXTURES: Record<string, A5Values> = Object.fromEntries(
  syntheticFormsA5().map(({ form }) => [form.fixtureId, formA5Values(form)]),
);
