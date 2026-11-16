import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { PDFFont, PDFPage, RGB } from "pdf-lib";
import { OWNER_NAME } from "./data";
import type { FormA5Style, SyntheticProcurement, SyntheticVendor } from "./data";
import {
  FORM_A5_LABELS as L,
  printedA5Values,
  formatAmount,
  formatDate,
  formatLineTkdn,
  formatTkdn,
  printedOfferTotal,
} from "./form-a5";

// Writes the one-page Form A5 of a synthetic Vendor. Only the generator and the tests use it; the
// app reads the written file from `public/files/`.

const hex = (value: string) =>
  rgb(
    parseInt(value.slice(1, 3), 16) / 255,
    parseInt(value.slice(3, 5), 16) / 255,
    parseInt(value.slice(5, 7), 16) / 255,
  );

interface Look {
  accent: RGB;
  border: RGB;
  head?: RGB;
  subtotal?: RGB;
  /** % TKDN on every line, not only on the sub jumlah. */
  everyLine: boolean;
}
const looks: Record<FormA5Style, Look> = {
  blue: {
    accent: hex("#1F5F9E"),
    border: hex("#8EA9C6"),
    head: hex("#D7E6F5"),
    everyLine: false,
  },
  yellow: {
    accent: hex("#3C7A3B"),
    border: hex("#808080"),
    head: hex("#FFE699"),
    subtotal: hex("#C6EFCE"),
    everyLine: true,
  },
  plain: { accent: hex("#000000"), border: hex("#000000"), everyLine: false },
};
const ink = hex("#1A1A1A");
const white = rgb(1, 1, 1);

const PAGE = { width: 595.28, height: 841.89 };
const LEFT = 48;
const RIGHT = PAGE.width - 48;

function wrap(text: string, width: number, font: PDFFont, size: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(next, size) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  lines.push(line);
  return lines;
}

/** Two letters from the Vendor name, without PT or CV, for the invented logo. */
const initials = (name: string) =>
  name
    .replace(/^(PT|CV)\s+/, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("");

interface Fonts {
  normal: PDFFont;
  bold: PDFFont;
}

function logo(page: PDFPage, style: FormA5Style, name: string, fonts: Fonts, top: number) {
  const size = 46,
    x = LEFT,
    y = top - size;
  const { accent } = looks[style];
  const letters = initials(name);
  const center = { x: x + size / 2, y: y + size / 2 };
  if (style === "blue") page.drawCircle({ ...center, size: size / 2, color: accent });
  else if (style === "yellow")
    page.drawSvgPath(
      `M ${size / 2} 0 L ${size} ${size / 2} L ${size / 2} ${size} L 0 ${size / 2} Z`,
      {
        x,
        y: y + size,
        color: accent,
      },
    );
  else
    page.drawRectangle({ x, y, width: size, height: size, borderColor: accent, borderWidth: 1.5 });
  const fontSize = 15;
  const width = fonts.bold.widthOfTextAtSize(letters, fontSize);
  page.drawText(letters, {
    x: center.x - width / 2,
    y: center.y - fontSize * 0.35,
    size: fontSize,
    font: fonts.bold,
    color: style === "plain" ? accent : white,
  });
}

type Cell = { text: string; align?: "left" | "right" | "center"; bold?: boolean };

/** Draws one table row from `top` down and returns the top of the next row. */
function row(
  page: PDFPage,
  fonts: Fonts,
  widths: number[],
  top: number,
  cells: (Cell | string)[],
  { height = 16, fill, border }: { height?: number; fill?: RGB; border: RGB },
) {
  let x = LEFT;
  cells.forEach((value, index) => {
    const cell = typeof value === "string" ? { text: value } : value;
    const width = widths[index];
    page.drawRectangle({
      x,
      y: top - height,
      width,
      height,
      color: fill,
      borderColor: border,
      borderWidth: 0.5,
    });
    const font = cell.bold ? fonts.bold : fonts.normal;
    const size = 8.5;
    const lines = cell.text.split("\n");
    lines.forEach((line, number) => {
      const textWidth = font.widthOfTextAtSize(line, size);
      if (textWidth > width - 6) throw new Error(`Teks terlalu lebar untuk kolom: ${line}`);
      const align = cell.align ?? "left";
      const offset =
        align === "left" ? 4 : align === "right" ? width - textWidth - 4 : (width - textWidth) / 2;
      const block = lines.length * (size + 2);
      page.drawText(line, {
        x: x + offset,
        y: top - (height - block) / 2 - (number + 1) * (size + 2) + 2.5,
        size,
        font,
        color: ink,
      });
    });
    x += width;
  });
  return top - height;
}

function componentTable(
  page: PDFPage,
  fonts: Fonts,
  procurementVendor: SyntheticVendor,
  top: number,
) {
  const form = procurementVendor.formA5;
  const look = looks[form.style];
  const table = printedA5Values(form).komponen_biaya!;
  const money = (amount: string): Cell => ({
    text: formatAmount(form.style, amount),
    align: "right",
  });
  const tkdn = (domestic: string, total: string): Cell => ({
    text: formatLineTkdn(form.style, domestic, total),
    align: "right",
  });
  const widths = [26, 165, 82, 82, 86, 58];
  const border = look.border;
  let y = row(
    page,
    fonts,
    widths,
    top,
    [
      { text: "A", align: "center", bold: true },
      { text: "Komponen Biaya", align: "center", bold: true },
      { text: "Biaya Komponen\nDalam Negeri (a)", align: "center", bold: true },
      { text: "Biaya Komponen\nLuar Negeri (b)", align: "center", bold: true },
      { text: "Total Biaya\n(c = a + b)", align: "center", bold: true },
      { text: "% TKDN\n(d = a / c)", align: "center", bold: true },
    ],
    { height: 30, fill: look.head, border },
  );
  const sections = [
    {
      numeral: "I",
      label: L.goods,
      lines: table.goods,
      total: table.printed.goods,
      sum: L.goodsTotal,
      tkdn: form.tkdn.goods,
    },
    {
      numeral: "II",
      label: L.services,
      lines: table.services,
      total: table.printed.services,
      sum: L.servicesTotal,
      tkdn: form.tkdn.services,
    },
  ];
  for (const section of sections) {
    y = row(
      page,
      fonts,
      widths,
      y,
      [
        { text: section.numeral, align: "center", bold: true },
        { text: section.label, bold: true },
        "",
        "",
        "",
        "",
      ],
      { border },
    );
    section.lines.forEach((line, index) => {
      y = row(
        page,
        fonts,
        widths,
        y,
        [
          { text: String(index + 1), align: "center" },
          line.name,
          money(line.domestic),
          money(line.foreign),
          money(line.total),
          look.everyLine ? tkdn(line.domestic, line.total) : "",
        ],
        { border },
      );
    });
    y = row(
      page,
      fonts,
      widths,
      y,
      [
        "",
        { text: section.sum, bold: true },
        { ...money(section.total.domestic), bold: true },
        { ...money(section.total.foreign), bold: true },
        { ...money(section.total.total), bold: true },
        { text: formatTkdn(form.style, section.tkdn), align: "right", bold: true },
      ],
      { fill: look.subtotal, border },
    );
  }
  const combined = table.printed.combined;
  y = row(
    page,
    fonts,
    widths,
    y,
    [
      { text: "III", align: "center", bold: true },
      { text: L.combined, bold: true },
      { ...money(combined.domestic), bold: true },
      { ...money(combined.foreign), bold: true },
      { ...money(combined.total), bold: true },
      "",
    ],
    { fill: look.subtotal, border },
  );
  y = row(
    page,
    fonts,
    widths,
    y,
    [{ text: "IV", align: "center" }, L.knb, "", "", money(String(form.knb)), ""],
    { border },
  );
  return row(
    page,
    fonts,
    widths,
    y,
    [
      { text: "V", align: "center", bold: true },
      { text: L.offerTotal, bold: true },
      "",
      "",
      { ...money(table.printed.offerTotal), bold: true },
      "",
    ],
    { fill: look.head, border },
  );
}

/** A Form A5 without Komponen Biaya prints only the five figures and the offer total. */
function summaryTable(page: PDFPage, fonts: Fonts, vendor: SyntheticVendor, top: number) {
  const form = vendor.formA5;
  const look = looks[form.style];
  const values = printedA5Values(form);
  const widths = [26, 300, 173];
  const money = (amount: string): Cell => ({
    text: formatAmount(form.style, amount),
    align: "right",
  });
  const percent = (ratio: string): Cell => ({
    text: formatTkdn(form.style, ratio),
    align: "right",
  });
  let y = row(
    page,
    fonts,
    widths,
    top,
    [
      { text: "No.", align: "center", bold: true },
      { text: "Uraian", align: "center", bold: true },
      { text: "Nilai", align: "center", bold: true },
    ],
    { height: 20, fill: look.head, border: look.border },
  );
  const lines: [string, Cell][] = [
    [L.hpb, money(values.hpb)],
    [L.hpj, money(values.hpj)],
    [L.tkdnGoods, percent(values.tkdn_barang)],
    [L.tkdnServices, percent(values.tkdn_jasa)],
    [L.knb, money(values.knb)],
  ];
  lines.forEach(([label, value], index) => {
    y = row(page, fonts, widths, y, [{ text: String(index + 1), align: "center" }, label, value], {
      height: 18,
      border: look.border,
    });
  });
  return row(
    page,
    fonts,
    widths,
    y,
    [
      "",
      { text: "Jumlah Nilai Penawaran", bold: true },
      { ...money(printedOfferTotal(form)), bold: true },
    ],
    { height: 18, fill: look.subtotal ?? look.head, border: look.border },
  );
}

/**
 * The one-page Form A5 of a synthetic Vendor. Fixed metadata and dates make the same data give
 * the same bytes, so the SHA-256 in the file registry only changes with the data.
 */
export async function renderFormA5Pdf(
  procurement: SyntheticProcurement,
  vendor: SyntheticVendor,
): Promise<Uint8Array> {
  const form = vendor.formA5;
  const look = looks[form.style];
  const document = await PDFDocument.create({ updateMetadata: false });
  const fixed = new Date(`${form.date}T08:00:00+08:00`);
  document.setTitle(`Form A5 - ${vendor.name}`);
  document.setAuthor(vendor.name);
  document.setSubject(procurement.name);
  document.setCreator("PRISM synthetic data");
  document.setProducer("pdf-lib");
  document.setCreationDate(fixed);
  document.setModificationDate(fixed);
  const fonts = {
    normal: await document.embedFont(StandardFonts.Helvetica),
    bold: await document.embedFont(StandardFonts.HelveticaBold),
  };
  const page = document.addPage([PAGE.width, PAGE.height]);
  const text = (
    value: string,
    x: number,
    y: number,
    { size = 9.5, bold = false, color = ink }: { size?: number; bold?: boolean; color?: RGB } = {},
  ) => page.drawText(value, { x, y, size, font: bold ? fonts.bold : fonts.normal, color });
  const centered = (value: string, y: number, size: number, bold = false) =>
    text(
      value,
      (PAGE.width - (bold ? fonts.bold : fonts.normal).widthOfTextAtSize(value, size)) / 2,
      y,
      {
        size,
        bold,
      },
    );

  // Kop surat: invented logo, name and address.
  let top = PAGE.height - 44;
  logo(page, form.style, vendor.name, fonts, top);
  let y = top - 13;
  for (const line of wrap(vendor.name, RIGHT - LEFT - 60, fonts.bold, 13)) {
    text(line, LEFT + 60, y, {
      size: 13,
      bold: true,
      color: form.style === "plain" ? ink : look.accent,
    });
    y -= 15;
  }
  for (const line of vendor.address) {
    text(line, LEFT + 60, y, { size: 8.5 });
    y -= 11;
  }
  top = Math.min(y, PAGE.height - 44 - 46) - 8;
  page.drawLine({
    start: { x: LEFT, y: top },
    end: { x: RIGHT, y: top },
    thickness: 1.5,
    color: look.accent,
  });

  centered("FORM A5", top - 30, 15, true);
  centered("Pernyataan Nilai Tingkat Komponen Dalam Negeri Barang dan Jasa", top - 45, 10);

  y = top - 72;
  const identity: [string, string][] = [
    ["Nama Penyedia Jasa", vendor.name],
    ["Nama Pengadaan", procurement.name],
    ["Lokasi", procurement.location],
  ];
  for (const [label, value] of identity) {
    text(label, LEFT, y);
    text(":", LEFT + 108, y);
    for (const line of wrap(value, RIGHT - LEFT - 118, fonts.normal, 9.5)) {
      text(line, LEFT + 118, y);
      y -= 13;
    }
    y -= 2;
  }

  y = form.components
    ? componentTable(page, fonts, vendor, y - 6)
    : summaryTable(page, fonts, vendor, y - 6);

  y -= 22;
  const statement =
    `Dengan ini kami menyatakan bahwa nilai Tingkat Komponen Dalam Negeri pada tabel di atas ` +
    `disusun dengan sebenarnya dan dapat diperiksa kembali oleh ${OWNER_NAME}. Apabila di ` +
    `kemudian hari ditemukan ketidaksesuaian, kami bersedia menerima ketentuan yang berlaku ` +
    `pada pengadaan ini.`;
  for (const line of wrap(statement, RIGHT - LEFT, fonts.normal, 9.5)) {
    text(line, LEFT, y);
    y -= 13;
  }

  // Place, date and the signature block; the Meterai box is an empty grey placeholder.
  const sign = 330;
  y -= 20;
  text(`${form.city}, ${formatDate(form.date)}`, sign, y);
  y -= 14;
  for (const line of wrap(vendor.name, RIGHT - sign, fonts.bold, 9.5)) {
    text(line, sign, y, { bold: true });
    y -= 13;
  }
  page.drawRectangle({
    x: sign,
    y: y - 52,
    width: 62,
    height: 40,
    color: rgb(0.86, 0.86, 0.86),
  });
  text("Meterai", sign + 31 - fonts.normal.widthOfTextAtSize("Meterai", 7.5) / 2, y - 35, {
    size: 7.5,
    color: rgb(0.35, 0.35, 0.35),
  });
  y -= 76;
  page.drawLine({
    start: { x: sign, y },
    end: { x: sign + 180, y },
    thickness: 0.75,
    color: ink,
  });
  text(vendor.signer, sign, y - 13, { bold: true });
  text("Direktur", sign, y - 26);

  return document.save({ useObjectStreams: false });
}
