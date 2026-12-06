import { PDFDocument, PageSizes, StandardFonts, rgb } from "pdf-lib";
import type { PDFFont, PDFPage } from "pdf-lib";
import type { WhatIfReport, WhatIfReportTable } from "../application/what-if-report";
import { pertaminaLogo } from "./pertamina-logo";

const [WIDTH, HEIGHT] = PageSizes.A4;
const MARGIN = 54;
const CONTENT = WIDTH - MARGIN * 2;
const LOGO_WIDTH = 100;
/** Where the content of every page starts, under the logo. */
const TOP = HEIGHT - 36 - (LOGO_WIDTH / pertaminaLogo.width) * pertaminaLogo.height - 18;
/** Where the content of every page ends, over the footer. */
const BOTTOM = 58;
const BLACK = rgb(0, 0, 0);
const GRAY = rgb(0.27, 0.27, 0.27);
const HEAD_FILL = rgb(217 / 255, 217 / 255, 217 / 255);
const TEXT = 9.5;
const LINE = 12.5;
const CELL = 8.5;
const CELL_LINE = 10.5;
const PAD = 4;

/** Characters Helvetica lacks, written the way a reader expects. */
const REPLACEMENTS: Record<string, string> = {
  "−": "-",
  "≥": ">=",
  "≤": "<=",
  "→": "ke",
};

/**
 * Every text of the PDF passes here: Helvetica writes only WinAnsi, and one character it cannot
 * write would fail the whole PDF. Narrow and other spaces become a space; the rest becomes "?".
 */
function cleaner(font: PDFFont) {
  const known = new Set(font.getCharacterSet());
  return (text: string) =>
    Array.from(text, (character) => {
      if (REPLACEMENTS[character]) return REPLACEMENTS[character];
      if (/\s/.test(character)) return " ";
      return known.has(character.codePointAt(0)!) ? character : "?";
    }).join("");
}

/** Lines of `text` within `width`; a word longer than the width is broken where it must. */
function wrap(text: string, width: number, font: PDFFont, size: number) {
  const fits = (line: string) => font.widthOfTextAtSize(line, size) <= width;
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ").filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (fits(next)) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const character of word) {
      if (line && !fits(line + character)) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  lines.push(line);
  return lines;
}

export async function renderWhatIfPdf(report: WhatIfReport): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const normal = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const clean = cleaner(normal);
  document.setTitle(clean(report.title));
  document.setCreator("PRISM");

  let page!: PDFPage;
  let y = 0;
  const newPage = () => {
    page = document.addPage([WIDTH, HEIGHT]);
    const scale = LOGO_WIDTH / pertaminaLogo.width;
    for (const path of pertaminaLogo.paths) {
      const hex = Number.parseInt(path.fill.slice(1), 16);
      page.drawSvgPath(path.d, {
        x: WIDTH - MARGIN - LOGO_WIDTH,
        y: HEIGHT - 36,
        scale,
        color: rgb((hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255),
      });
    }
    y = TOP;
  };
  const write = (text: string, x: number, font: PDFFont, size: number, color = BLACK) =>
    page.drawText(text, { x, y, font, size, color });

  newPage();
  // Title, centred and underlined as on a Berita Acara.
  const title = clean(report.title).toUpperCase();
  const titleWidth = bold.widthOfTextAtSize(title, 12);
  write(title, (WIDTH - titleWidth) / 2, bold, 12);
  page.drawLine({
    start: { x: (WIDTH - titleWidth) / 2, y: y - 2 },
    end: { x: (WIDTH + titleWidth) / 2, y: y - 2 },
    thickness: 0.8,
    color: BLACK,
  });
  y -= 28;

  const labelWidth = 118;
  for (const [label, value] of report.facts) {
    const lines = wrap(clean(value), CONTENT - labelWidth - 12, normal, TEXT);
    write(clean(label), MARGIN, normal, TEXT);
    write(":", MARGIN + labelWidth, normal, TEXT);
    for (const line of lines) {
      write(line, MARGIN + labelWidth + 12, normal, TEXT);
      y -= LINE;
    }
  }

  for (const table of report.tables) {
    y -= 12;
    drawTable(table);
  }

  function drawTable(table: WhatIfReportTable) {
    const share = table.columns.reduce((total, column) => total + column.width, 0);
    const widths = table.columns.map((column) => (column.width / share) * CONTENT);
    const cells = (texts: readonly string[], font: PDFFont) =>
      texts.map((text, index) => wrap(clean(text), widths[index] - PAD * 2, font, CELL));
    const heightOf = (lines: string[][]) =>
      Math.max(...lines.map((cell) => cell.length)) * CELL_LINE + PAD * 2 - 2;
    const head = cells(
      table.columns.map((column) => column.label),
      bold,
    );
    const headHeight = heightOf(head);

    const drawRow = (lines: string[][], height: number, font: PDFFont, fill?: typeof HEAD_FILL) => {
      let x = MARGIN;
      lines.forEach((cell, index) => {
        const width = widths[index];
        page.drawRectangle({
          x,
          y: y - height,
          width,
          height,
          color: fill,
          borderWidth: 0.5,
          borderColor: BLACK,
        });
        const align = fill ? "center" : table.columns[index].align;
        // Lines sit in the middle of the row, whichever cell is taller.
        const top = (height - cell.length * CELL_LINE) / 2;
        cell.forEach((line, row) => {
          const textWidth = font.widthOfTextAtSize(line, CELL);
          const offset =
            align === "left"
              ? PAD
              : align === "right"
                ? width - PAD - textWidth
                : (width - textWidth) / 2;
          page.drawText(line, {
            x: x + offset,
            y: y - top - CELL - row * CELL_LINE + 2,
            font,
            size: CELL,
            color: BLACK,
          });
        });
        x += width;
      });
      y -= height;
    };

    // The heading stays with the table head and its first row.
    const first = table.rows[0] ? heightOf(cells(table.rows[0], normal)) : 0;
    if (y - LINE - headHeight - first < BOTTOM) newPage();
    write(clean(table.heading), MARGIN, bold, TEXT + 0.5);
    y -= 8;
    drawRow(head, headHeight, bold, HEAD_FILL);
    for (const row of table.rows) {
      const lines = cells(row, normal);
      const height = heightOf(lines);
      // A row never splits across pages; the next page repeats the table head.
      if (y - height < BOTTOM) {
        newPage();
        drawRow(head, headHeight, bold, HEAD_FILL);
      }
      drawRow(lines, height, normal);
    }
  }

  const pages = document.getPages();
  pages.forEach((each, index) => {
    const number = `Halaman ${index + 1} dari ${pages.length}`;
    const numberWidth = normal.widthOfTextAtSize(number, 7.5);
    each.drawLine({
      start: { x: MARGIN, y: 40 },
      end: { x: WIDTH - MARGIN, y: 40 },
      thickness: 0.5,
      color: GRAY,
    });
    wrap(clean(report.footer), CONTENT - numberWidth - 16, normal, 7.5).forEach((line, row) =>
      each.drawText(line, { x: MARGIN, y: 31 - row * 9, font: normal, size: 7.5, color: GRAY }),
    );
    each.drawText(number, {
      x: WIDTH - MARGIN - numberWidth,
      y: 31,
      font: normal,
      size: 7.5,
      color: GRAY,
    });
  });
  return document.save();
}
