import type { Actor } from "../../../shared/kernel/actor";
import { compareDecimals, editKey, subtractDecimals } from "../domain/what-if";
import type { CostAmounts, CostLine, CostSection, TkdnAdjust } from "../domain/what-if";
import type { HargaTarget, ScenarioListing, WhatIfVendor, WhatIfWorkspace } from "./what-if";
import {
  OLD_SCENARIO,
  amount,
  percent,
  percentChange,
  rupiah,
  rupiahSign,
  shortPercent,
  signedRupiah,
  targetChange,
  unreachableTarget,
} from "./what-if-format";

export interface WhatIfReportColumn {
  label: string;
  /** The heading over this and its neighbours with the same group. */
  group?: string;
  align: "left" | "right" | "center";
  /** Share of the table width. */
  width: number;
}

export interface WhatIfReportTable {
  columns: readonly WhatIfReportColumn[];
  /** One text per column. */
  rows: readonly (readonly string[])[];
  /** Rows that add up those above them, such as Sub jumlah, by index. */
  summaryRows?: readonly number[];
}

/** A heading with a table, sentences under it, or both. */
export interface WhatIfReportSection {
  heading: string;
  table?: WhatIfReportTable;
  lines?: readonly string[];
}

/**
 * What the What-if PDF says (DEC-022, Pembaruan 6 Desember 2026): an internal paper for the
 * Negosiasi Opsi, never a Hasil Evaluasi or Berita Acara. Texts are as the screen writes them; the
 * PDF writer only lays them out.
 */
export interface WhatIfReport {
  title: string;
  /** Label and value, in order. */
  facts: readonly (readonly [string, string])[];
  sections: readonly WhatIfReportSection[];
  /** Under every page, beside its page number. */
  footer: string;
}

export interface WhatIfReportInput {
  /** The simulation as open, saved or not. */
  workspace: WhatIfWorkspace;
  procurement: { name: string; number: string };
  /** The Akun exporting it. */
  printedBy: Actor | null;
  printedAt: string;
  /** The time zone of the Profil. */
  timeZone: string;
  /** The Skenario Tersimpan open, when the PDF is made from one. */
  scenario?: ScenarioListing;
  /** The Harga Target the screen shows: of the Vendor and to the rank picked. */
  target?: { vendorId: string; rank: number; value: HargaTarget };
}

/** A moment as the screen writes it: "6 Des 2026, 17.40 WITA". */
const reportTime = (value: string, timeZone: string) =>
  new Date(value).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  });

export function buildWhatIfReport({
  workspace,
  procurement,
  printedBy,
  printedAt,
  timeZone,
  target,
  scenario,
}: WhatIfReportInput): WhatIfReport {
  const { titikAwal, preferences, thresholds } = workspace;
  const rank = (row: { rank: number; tied: boolean }) =>
    row.tied ? `${row.rank} (Seri)` : String(row.rank);
  return {
    title: "Hasil Simulasi What-if",
    facts: [
      ["Pengadaan", procurement.name],
      ["Nomor Pengadaan", procurement.number],
      ...(scenario ? scenarioFacts(scenario, timeZone) : []),
      ["Titik Awal", `Hasil Evaluasi HEA ${reportTime(titikAwal.createdAt, timeZone)}`],
      ...(titikAwal.actor ? [["Dihitung oleh", titikAwal.actor.name] as const] : []),
      [
        "Preferensi barang",
        `${shortPercent(preferences.goods)} (ambang TKDN ${shortPercent(thresholds.goods)})`,
      ],
      [
        "Preferensi jasa",
        `${shortPercent(preferences.services)} (ambang TKDN ${shortPercent(thresholds.services)})`,
      ],
    ],
    sections: [
      {
        heading: "HEA dan Peringkat Vendor",
        table: {
          columns: [
            { label: "Peringkat Simulasi", align: "center", width: 1.1 },
            { label: "Vendor", align: "left", width: 2.6 },
            { label: "HEA Titik Awal", align: "right", width: 1.6 },
            { label: "HEA Simulasi", align: "right", width: 1.6 },
            { label: "Selisih HEA", align: "right", width: 1.5 },
            { label: "Peringkat Titik Awal", align: "center", width: 1.1 },
          ],
          rows: workspace.results.map((row) => {
            const was = titikAwal.results.find((other) => other.vendorId === row.vendorId)!;
            return [
              rank(row),
              row.vendorName,
              rupiah(was.hea),
              rupiah(row.hea),
              signedRupiah(row.heaChange),
              rank(was),
            ];
          }),
        },
      },
      ...changedSections(workspace),
      ...targetSection(workspace, target),
    ],
    footer: `Simulasi What-if PRISM · bukan Hasil Evaluasi · dicetak ${reportTime(printedAt, timeZone)}${printedBy ? ` oleh ${printedBy.name}` : ""}`,
  };
}

const sectionName: Record<CostSection, string> = { goods: "barang", services: "jasa" };

/** "Yang menyesuaikan" as the TKDN entry names it. */
const adjusting: Record<TkdnAdjust, string> = {
  total: "Biaya Total tetap",
  foreign: "Biaya Luar Negeri menyesuaikan",
  domestic: "Biaya Dalam Negeri menyesuaikan",
};

const differs = (a: CostAmounts, b: CostAmounts) =>
  (["domestic", "foreign", "total"] as const).some(
    (column) => compareDecimals(a[column], b[column]) !== 0,
  );

/** "−Rp309.883.947 (−5,16%)": a change and its percent of the Titik Awal value. */
function change(before: string, after: string) {
  const moved = subtractDecimals(after, before);
  if (rupiahSign(moved) === 0) return "Rp0";
  const share = percentChange(before, after);
  return share === undefined ? signedRupiah(moved) : `${signedRupiah(moved)} (${share}%)`;
}

/** The Vendor's edits that changed its table: without a typed TKDN it can no longer reach. */
const appliedEdits = (workspace: WhatIfWorkspace, vendor: WhatIfVendor) =>
  workspace.edits.filter(
    (edit) =>
      edit.vendorId === vendor.id && !("tkdn" in edit && vendor.unreached.includes(editKey(edit))),
  );

/**
 * For the Vendors with an edit applied, in Titik Awal rank order: how their Jumlah Nilai
 * Penawaran and TKDN moved, then per Vendor the Komponen Biaya that changed and the TKDN typed.
 */
function changedSections(workspace: WhatIfWorkspace): WhatIfReportSection[] {
  const vendors = workspace.vendors.filter((vendor) => appliedEdits(workspace, vendor).length);
  if (!vendors.length) return [];
  const group = (name: string, labels: string[], width: number) =>
    labels.map((label) => ({ label, group: name, align: "right" as const, width }));
  return [
    {
      heading: "Vendor yang diubah",
      table: {
        columns: [
          { label: "Vendor", align: "left", width: 2.1 },
          ...group("Jumlah Nilai Penawaran", ["Titik Awal", "Simulasi", "Selisih"], 1.55),
          ...group("TKDN barang", ["Titik Awal", "Simulasi"], 0.85),
          ...group("TKDN jasa", ["Titik Awal", "Simulasi"], 0.85),
        ],
        rows: vendors.map((vendor) => {
          const was = workspace.titikAwal.results.find((row) => row.vendorId === vendor.id)!;
          const now = workspace.results.find((row) => row.vendorId === vendor.id)!;
          const before = vendor.titikAwalForm.offerTotal;
          const after = vendor.form.offerTotal;
          return [
            vendor.name,
            rupiah(before),
            rupiah(after),
            change(before, after),
            percent(was.tkdn.goods),
            percent(now.tkdn.goods),
            percent(was.tkdn.services),
            percent(now.tkdn.services),
          ];
        }),
      },
    },
    ...vendors.flatMap((vendor) => componentSection(workspace, vendor)),
  ];
}

function componentSection(workspace: WhatIfWorkspace, vendor: WhatIfVendor): WhatIfReportSection[] {
  const { titikAwalForm: before, form: after } = vendor;
  const rows: string[][] = [];
  const summaryRows: number[] = [];
  const row = (name: string, was: CostAmounts, now: CostAmounts) => [
    name,
    ...[was, now].flatMap((values) => [values.domestic, values.foreign, values.total].map(amount)),
  ];
  for (const section of ["goods", "services"] as const) {
    const total = section === "goods" ? "goodsTotal" : "servicesTotal";
    const lines = after[section]
      .map((line, index): [CostLine, CostLine] => [before[section][index], line])
      .filter(([was, now]) => differs(was, now));
    if (!lines.length && !differs(before[total], after[total])) continue;
    for (const [was, now] of lines) rows.push(row(now.name, was, now));
    // As the Form A5 table names them; a Vendor without Komponen Biaya only has these rows.
    const label = section === "goods" ? "barang (HPB)" : "jasa (HPJ)";
    summaryRows.push(rows.length);
    rows.push(
      row(
        after.withoutComponents
          ? `${label[0].toUpperCase()}${label.slice(1)}`
          : `Sub jumlah ${label}`,
        before[total],
        after[total],
      ),
    );
  }
  if (compareDecimals(before.knb, after.knb) !== 0)
    rows.push([
      "Komponen Bukan Biaya (KNB)",
      "",
      "",
      amount(before.knb),
      "",
      "",
      amount(after.knb),
    ]);
  const lines = appliedEdits(workspace, vendor).flatMap((edit) =>
    "tkdn" in edit
      ? [
          `TKDN ${sectionName[edit.tkdn.section]} diketik ${percent(edit.tkdn.value)} (${adjusting[edit.tkdn.adjust]})`,
        ]
      : [],
  );
  if (!rows.length && !lines.length) return [];
  const column = (label: string, group?: string) => ({
    label,
    group,
    align: "right" as const,
    width: 1,
  });
  return [
    {
      heading: `Komponen Biaya yang berubah · ${vendor.name}`,
      ...(rows.length && {
        table: {
          columns: [
            { label: "Komponen Biaya (Rp)", align: "left", width: 2.1 },
            ...["Titik Awal", "Simulasi"].flatMap((group) =>
              ["Dalam Negeri", "Luar Negeri", "Total"].map((label) => column(label, group)),
            ),
          ],
          rows,
          summaryRows,
        },
      }),
      ...(lines.length && { lines }),
    },
  ];
}

/** Name, the label of an older Hasil Evaluasi, Catatan, when and by whom it was saved. */
function scenarioFacts({ scenario, old }: ScenarioListing, timeZone: string) {
  const facts: [string, string][] = [
    ["Skenario Tersimpan", old ? `${scenario.name}\n${OLD_SCENARIO}` : scenario.name],
  ];
  if (scenario.note) facts.push(["Catatan", scenario.note]);
  facts.push(["Disimpan", reportTime(scenario.savedAt, timeZone)]);
  if (scenario.actor) facts.push(["Disimpan oleh", scenario.actor.name]);
  return facts;
}

/**
 * The Harga Target shown. One the Vendor already holds, such as one applied, is left out: an
 * applied one shows among the changes.
 */
function targetSection(
  workspace: WhatIfWorkspace,
  target: WhatIfReportInput["target"],
): WhatIfReportSection[] {
  if (!target || target.value.status === "held") return [];
  const { value } = target;
  const vendor = workspace.vendors.find((item) => item.id === target.vendorId);
  if (!vendor) return [];
  const outcome =
    value.status === "unreachable"
      ? `tidak tercapai, ${unreachableTarget[value.reason]}`
      : `Jumlah Nilai Penawaran ${rupiah(value.offerTotal.now)} menjadi ${rupiah(value.offerTotal.target)} (${targetChange(value)})`;
  return [
    { heading: "Harga Target", lines: [`${vendor.name} ke peringkat ${target.rank}: ${outcome}.`] },
  ];
}

/** "What-if-PRC-2026-009-2026-12-06.pdf": the Pengadaan and the day printed, in the Profil zone. */
export function whatIfReportFilename(
  procurement: { number: string },
  printedAt: string,
  timeZone: string,
) {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(printedAt));
  return `What-if-${procurement.number.replace(/[^\w-]/g, "-")}-${day}.pdf`;
}
