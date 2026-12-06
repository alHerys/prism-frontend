import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  VerticalAlign,
  WidthType,
} from "docx";
import type { IRunOptions, ITableRowOptions } from "docx";
import type {
  BeritaAcara,
  CommercialFigures,
  VendorTableLayout,
} from "../application/berita-acara";

/** A blank the Evaluator fills in; in tables a blank is an empty cell. */
const BLANK = "…………………";
const FONT = "Arial";
const HEAD_FILL = "D9D9D9";
/** A4 portrait, in twips. */
const PAGE = { width: 11906, height: 16838 };

const ADMIN_DOCUMENTS = [
  "Surat Penawaran",
  "Pakta Integritas",
  "Surat Pernyataan Penyedia Barang/Jasa",
  "Surat Pernyataan Pimpinan Penyedia",
  "Surat Pernyataan menyetujui Rancangan Kontrak",
  "Surat Pernyataan Kerahasiaan dan Kesesuaian Dokumen",
  "Akta Pendirian Perusahaan dan Akta Perubahan terakhir yang mencantumkan nama Direksi/Pengurus dan Pemegang Saham",
];

type RunOptions = { size?: number; bold?: boolean; color?: string; underline?: boolean };
const run = (text: string, o: RunOptions = {}) =>
  new TextRun({
    text,
    font: FONT,
    size: o.size ?? 22,
    bold: o.bold,
    color: o.color,
    underline: o.underline ? {} : undefined,
  } satisfies IRunOptions);

interface ParagraphOptions {
  after?: number;
  align?: (typeof AlignmentType)[keyof typeof AlignmentType];
  /** Kept on the page of what follows. */
  keep?: boolean;
  indent?: { left: number; hanging?: number };
}
function paragraph(children: string | TextRun[], o: ParagraphOptions = {}) {
  return new Paragraph({
    children: typeof children === "string" ? [run(children)] : children,
    spacing: { after: o.after ?? 80, line: 260 },
    alignment: o.align ?? AlignmentType.JUSTIFIED,
    keepNext: o.keep,
    indent: o.indent,
    tabStops: o.indent?.hanging ? [{ type: TabStopType.LEFT, position: o.indent.left }] : undefined,
  });
}
const gap = () => new Paragraph({ children: [], spacing: { after: 120 } });

const line = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
const borders = { top: line, bottom: line, left: line, right: line };
const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };

interface CellOptions {
  size?: number;
  bold?: boolean;
  color?: string;
  fill?: string;
  span?: number;
  rowSpan?: number;
  pad?: number;
  align?: (typeof AlignmentType)[keyof typeof AlignmentType];
}
/** A table cell; a line break in the text starts a new paragraph. */
function cell(text: string, o: CellOptions = {}) {
  return new TableCell({
    children: text.split("\n").map(
      (part) =>
        new Paragraph({
          alignment: o.align ?? AlignmentType.CENTER,
          // A table stays on the page of what follows it.
          keepNext: true,
          spacing: { after: 0 },
          children: [run(part, { size: o.size ?? 20, bold: o.bold, color: o.color })],
        }),
    ),
    columnSpan: o.span,
    rowSpan: o.rowSpan,
    verticalAlign: VerticalAlign.CENTER,
    shading: o.fill ? { type: ShadingType.CLEAR, color: "auto", fill: o.fill } : undefined,
    margins: { top: 40, bottom: 40, left: o.pad ?? 50, right: o.pad ?? 50 },
    borders,
  });
}
/** A row is never split across two pages. */
const row = (o: ITableRowOptions) => new TableRow({ cantSplit: true, ...o });

function table(rows: TableRow[], widths: number[], plain = false) {
  return new Table({
    rows,
    borders: plain
      ? {
          top: none,
          bottom: none,
          left: none,
          right: none,
          insideHorizontal: none,
          insideVertical: none,
        }
      : undefined,
    layout: TableLayoutType.FIXED,
    columnWidths: widths,
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
  });
}
function plainCell(text: string, width: number) {
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    borders: { top: none, bottom: none, left: none, right: none },
    children: [new Paragraph({ spacing: { after: 40 }, children: [run(text)] })],
  });
}

const item = (text: string, left: number, keep = false) =>
  paragraph(text, { indent: { left, hanging: 360 }, keep });

function header(logo: Uint8Array) {
  return new Header({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          run("F - 03", { size: 14, color: "808080" }),
          run("\t"),
          new ImageRun({ type: "png", data: logo, transformation: { width: 150, height: 45 } }),
        ],
      }),
    ],
  });
}
function footer() {
  return new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16, color: "808080" }),
        ],
      }),
    ],
  });
}

function opening(content: BeritaAcara, fpp: string) {
  return [
    paragraph([run("BERITA ACARA", { bold: true, underline: true })], {
      align: AlignmentType.CENTER,
      after: 0,
    }),
    paragraph([run("REKAPITULASI HASIL EVALUASI DOKUMEN PENAWARAN", { bold: true })], {
      align: AlignmentType.CENTER,
      after: 0,
    }),
    paragraph([run(`No. ${BLANK}`, { bold: true })], { align: AlignmentType.CENTER, after: 280 }),
    paragraph(
      `Pada hari ini, ${BLANK} tanggal ${BLANK}. Fungsi Procurement dan Fungsi Peminta Pengadaan (FPP) - ${fpp} telah melaksanakan Rekapitulasi Hasil Evaluasi Dokumen Penawaran untuk Pekerjaan sebagai berikut:`,
    ),
    table(
      [
        row({
          children: [
            plainCell("Nama Pekerjaan", 2200),
            plainCell(":", 300),
            plainCell(content.workName, 6526),
          ],
        }),
        row({
          children: [
            plainCell("Dokumen Tender", 2200),
            plainCell(":", 300),
            plainCell(`${BLANK} tanggal ${BLANK}`, 6526),
          ],
        }),
      ],
      [2200, 300, 6526],
      true,
    ),
    gap(),
    paragraph("Pokok-Pokok Rekapitulasi Hasil Evaluasi Dokumen Penawaran adalah sebagai berikut:"),
    item(
      `1.\tMengacu hasil Pembukaan Dokumen Penawaran dan Evaluasi Administrasi sebagaimana tertuang dalam Berita Acara No. ${BLANK} tanggal ${BLANK} maka dilakukan evaluasi sebagai berikut:`,
      360,
    ),
    item("1)\tEvaluasi Administrasi", 720),
    paragraph(
      "Evaluasi administrasi dengan sistem gugur (on/off) dengan pemeriksaan dan perbandingan antara pemenuhan dokumen persyaratan Administrasi yang disampaikan oleh Peserta Pemilihan terhadap persyaratan yang ditetapkan dalam Dokumen Tender.",
      { indent: { left: 720 } },
    ),
    item("2)\tRincian Hasil Evaluasi Administrasi sebagai berikut:", 720, true),
  ];
}

function adminTable(names: string[]) {
  return table(
    [
      row({
        tableHeader: true,
        children: [
          cell("NO.", { rowSpan: 2, fill: HEAD_FILL }),
          cell("NAMA PESERTA PEMILIHAN", { rowSpan: 2, fill: HEAD_FILL }),
          cell("KESESUAIAN DOKUMEN\nSESUAI (V) ATAU TIDAK SESUAI (X)", {
            span: 7,
            fill: HEAD_FILL,
          }),
          cell("KESIMPULAN", { rowSpan: 2, fill: HEAD_FILL }),
        ],
      }),
      row({
        tableHeader: true,
        children: ADMIN_DOCUMENTS.map((_, i) => cell(String(i + 1), { fill: HEAD_FILL })),
      }),
      ...names.map((name, i) =>
        row({
          children: [
            cell(`${i + 1}.`),
            cell(name, { align: AlignmentType.LEFT }),
            ...ADMIN_DOCUMENTS.map(() => cell("")),
            cell(""),
          ],
        }),
      ),
    ],
    [500, 3300, ...ADMIN_DOCUMENTS.map(() => 450), 2076],
  );
}

function adminNotes(fpp: string) {
  return [
    gap(),
    paragraph([run("Keterangan Nama Dokumen:", { bold: true, underline: true })], { after: 0 }),
    ...ADMIN_DOCUMENTS.map((name, i) =>
      paragraph(`${i + 1}.\t${name}`, { indent: { left: 360, hanging: 360 }, after: 0 }),
    ),
    gap(),
    item("3)\tEvaluasi Teknis dan HSSE Plan", 720),
    item(
      `a.\tEvaluasi Teknis menggunakan metode scoring dan score penawaran teknis harus memenuhi passing grade ${BLANK} dalam skala 100.`,
      1080,
    ),
    item(
      `b.\tEvaluasi HSSE Plan menggunakan metode scoring dan score HSSE Plan harus memenuhi passing grade minimal ${BLANK} dalam skala 100%.`,
      1080,
    ),
    item(
      `c.\tEvaluasi Teknis dan HSSE Plan dilaksanakan oleh FPP - ${fpp} dengan hasil yang disampaikan kepada Fungsi Procurement melalui Discussion Forum SAPP-SmartGEP pada ${BLANK}.`,
      1080,
    ),
    item("d.\tRincian Hasil Evaluasi Teknis dan HSSE Plan sebagai berikut:", 1080, true),
  ];
}

function technicalTable(names: string[]) {
  const head = { fill: HEAD_FILL, size: 18 };
  return table(
    [
      row({
        tableHeader: true,
        children: [
          cell("NO", { rowSpan: 2, ...head }),
          cell("NAMA PESERTA PEMILIHAN", { rowSpan: 2, ...head }),
          cell("EVALUASI TEKNIS", { span: 2, ...head }),
          cell("EVALUASI HSSE PLAN", { span: 2, ...head }),
          cell("KESIMPULAN", { rowSpan: 2, ...head }),
        ],
      }),
      row({
        tableHeader: true,
        children: ["SCORE", "KETERANGAN", "SCORE", "KETERANGAN"].map((s) => cell(s, head)),
      }),
      ...names.map((name, i) =>
        row({
          children: [
            cell(`${i + 1}.`),
            cell(name, { align: AlignmentType.LEFT }),
            ...[0, 1, 2, 3, 4].map(() => cell("")),
          ],
        }),
      ),
    ],
    [500, 2200, 900, 1450, 900, 1450, 1626],
  );
}

function commercialNotes(fpp: string) {
  return [
    gap(),
    item("4)\tEvaluasi TKDN dan Evaluasi Komersial", 720),
    item(
      `a.\tEvaluasi TKDN dengan sistem gugur dengan pemeriksaan dan perbandingan antara pemenuhan dokumen persyaratan TKDN yang disampaikan oleh Peserta Pemilihan terhadap persyaratan yang ditetapkan dalam Dokumen Tender. Adapun persyaratan nilai minimum TKDN adalah ${BLANK}.`,
      1080,
    ),
    item(
      "b.\tEvaluasi Komersial dengan sistem gugur dengan pemeriksaan dan perbandingan antara pemenuhan dokumen persyaratan komersial yang disampaikan oleh Peserta Pemilihan terhadap persyaratan yang ditetapkan dalam Dokumen Tender.",
      1080,
    ),
    item(
      `c.\tEvaluasi TKDN dan Evaluasi Komersial telah dilaksanakan oleh FPP - ${fpp} dengan hasil yang disampaikan kepada Fungsi Procurement melalui Discussion Forum SAPP-SmartGEP pada ${BLANK}.`,
      1080,
    ),
    item("d.\tRincian Hasil Evaluasi TKDN dan Komersial sebagai berikut:", 1080, true),
  ];
}

/** The font and cell margin the layout chose for the tables with a column per Vendor. */
const vendorCell = (layout: VendorTableLayout) => ({ size: layout.size, pad: layout.margin });
/** A rupiah figure, its "Rp" on a line of its own when the layout would not fit it otherwise. */
const rupiah = (layout: VendorTableLayout, text: string) =>
  layout.splitRp ? text.replace(/^Rp/, "Rp\n") : text;

/** Rincian TKDN dan Komersial: a column for the OE and one per Vendor. */
function commercialTable(content: BeritaAcara) {
  const { vendors, table: layout } = content;
  const vs = vendorCell(layout);
  const { label: labelWidth, column: width } = layout.detail;
  const figures = (key: keyof CommercialFigures) =>
    [content.oe, ...vendors].map((column) => cell(rupiah(layout, column[key]), vs));
  return table(
    [
      row({
        tableHeader: true,
        children: [
          cell("Komponen", { rowSpan: 2, fill: HEAD_FILL, ...vs }),
          cell("OE", { rowSpan: 2, fill: HEAD_FILL, ...vs }),
          ...vendors.map((v) => cell(v.name, { fill: HEAD_FILL, ...vs })),
        ],
      }),
      row({
        tableHeader: true,
        children: [cell("Harga Penawaran Awal", { span: vendors.length, fill: HEAD_FILL, ...vs })],
      }),
      ...(
        [
          ["Prime Cost", "primeCost"],
          ["Total Harga + K&R", "totalWithMargin"],
          ["Total Pembulatan Harga + K&R", "rounded"],
        ] as const
      ).map(([label, key]) =>
        row({
          children: [cell(label, { align: AlignmentType.LEFT, ...vs }), ...figures(key)],
        }),
      ),
      row({
        children: [
          cell("TKDN", { align: AlignmentType.LEFT, ...vs }),
          cell("", vs),
          ...vendors.map((v) => cell(v.tkdn, vs)),
        ],
      }),
      row({
        children: [
          cell("Rincian Penawaran terhadap OE/HPS", { span: 2, align: AlignmentType.LEFT, ...vs }),
          ...vendors.map((v) => cell(v.position, vs)),
        ],
      }),
    ],
    [labelWidth, width, ...vendors.map(() => width)],
  );
}

/** Rekapitulasi: one column per Vendor, filled with Komitmen TKDN, Pembulatan, HEA and Peringkat. */
function recapTable(content: BeritaAcara) {
  const { vendors, table: layout } = content;
  const vs = vendorCell(layout);
  const { number: numberWidth, label: labelWidth, vendor: width } = layout.recap;
  const blank = vendors.map(() => "");
  const oeRounded = content.oe.rounded
    ? layout.splitTitle
      ? content.oe.rounded.replace(/^Rp/, "Rp\n")
      : content.oe.rounded
    : BLANK;
  const recapRow = (no: string | undefined, label: string, values: string[]) =>
    row({
      children: [
        ...(no === undefined ? [cell(label, { span: 2, ...vs })] : [cell(no, vs), cell(label, vs)]),
        ...values.map((value) => cell(value, vs)),
      ],
    });
  return table(
    [
      row({
        tableHeader: true,
        children: [
          cell("No", { fill: HEAD_FILL, ...vs }),
          cell("DOKUMEN PENAWARAN", { fill: HEAD_FILL, ...vs }),
          ...vendors.map((v) => cell(v.name, { fill: HEAD_FILL, ...vs })),
        ],
      }),
      recapRow("I", "Aspek Administrasi", blank),
      recapRow("II", `Aspek Teknis Scoring (${BLANK})`, blank),
      recapRow("III", `Aspek HSSE Plan Passing Grade ${BLANK}`, blank),
      recapRow(
        "IV",
        `Aspek TKDN (${BLANK})`,
        vendors.map((v) => v.tkdn),
      ),
      recapRow(
        "V",
        `Aspek Komersial\n(${oeRounded})`,
        vendors.map((v) => rupiah(layout, v.rounded)),
      ),
      recapRow(
        "VI",
        "HEA",
        vendors.map((v) => rupiah(layout, v.hea)),
      ),
      recapRow(undefined, "Keterangan", blank),
      recapRow(
        undefined,
        "Peringkat",
        vendors.map((v) => v.rank),
      ),
      recapRow(undefined, "Dilakukan Negosiasi", blank),
    ],
    [numberWidth, labelWidth, ...vendors.map(() => width)],
  );
}

function closing() {
  return [
    gap(),
    paragraph(
      "Demikian Berita Acara ini dibuat dan merupakan bagian yang tidak terpisahkan dari Dokumen Pemilihan Penyedia untuk dapat dipergunakan sebagaimana mestinya.",
      { keep: true },
    ),
    paragraph([run("Pertamina Patra Niaga Kalimantan", { bold: true })], { keep: true }),
    table(
      [
        row({
          tableHeader: true,
          children: ["No", "Fungsi", "Nama", "Tanda Tangan"].map((s) =>
            cell(s, { fill: "1F3864", color: "FFFFFF", bold: true }),
          ),
        }),
        ...[1, 2, 3, 4].map((n) =>
          row({
            height: { value: 900, rule: "atLeast" },
            children: [cell(String(n)), cell(BLANK), cell(BLANK), cell("")],
          }),
        ),
      ],
      [600, 3000, 3000, 2426],
    ),
  ];
}

/** The Berita Acara Rekapitulasi (F-03) as a Word file, one portrait section. */
export async function writeBeritaAcara(
  content: BeritaAcara,
  logo: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  const fpp = content.functionName ?? BLANK;
  const names = content.vendors.map((v) => v.name);
  const document = new Document({
    creator: "PRISM",
    title: "Berita Acara Rekapitulasi Hasil Evaluasi Dokumen Penawaran",
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: PAGE.width, height: PAGE.height },
            margin: { top: 1440, right: 1440, bottom: 1200, left: 1440, header: 600 },
          },
        },
        headers: { default: header(logo) },
        footers: { default: footer() },
        children: [
          ...opening(content, fpp),
          adminTable(names),
          ...adminNotes(fpp),
          technicalTable(names),
          ...commercialNotes(fpp),
          commercialTable(content),
          gap(),
          item(
            "2.\tBerdasarkan hasil evaluasi diatas, berikut adalah rekapitulasi evaluasi penawaran:",
            360,
            true,
          ),
          recapTable(content),
          ...closing(),
        ],
      },
    ],
  });
  return new Uint8Array(await Packer.toArrayBuffer(document));
}
