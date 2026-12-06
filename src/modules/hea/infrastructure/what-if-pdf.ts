import { PDFDocument, PageSizes, StandardFonts, rgb } from "pdf-lib";
import type { PDFFont, PDFPage } from "pdf-lib";
import type {
  WhatIfReport,
  WhatIfReportColumn,
  WhatIfReportTable,
} from "../application/what-if-report";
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
const SUM_FILL = rgb(242 / 255, 242 / 255, 242 / 255);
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
 * write would fail the whole PDF. Line breaks stay, narrow and other spaces become a space; the rest
 * becomes "?".
 */
function cleaner(font: PDFFont) {
  const known = new Set(font.getCharacterSet());
  return (text: string) =>
    Array.from(text.replace(/\r\n?/g, "\n"), (character) => {
      if (REPLACEMENTS[character]) return REPLACEMENTS[character];
      if (character === "\n") return character;
      if (/\s/.test(character)) return " ";
      return known.has(character.codePointAt(0)!) ? character : "?";
    }).join("");
}

/**
 * Lines of `text` within `width`, keeping its line breaks; a word longer than the width is broken
 * where it must.
 */
function wrap(text: string, width: number, font: PDFFont, size: number): string[] {
  if (text.includes("\n"))
    return text.split("\n").flatMap((paragraph) => wrap(paragraph, width, font, size));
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

  /** Starts a new page unless `height` still fits above the footer. */
  const room = (height: number) => {
    if (y - height < BOTTOM) newPage();
  };

  const labelWidth = 118;
  for (const [label, value] of report.facts) {
    wrap(clean(value), CONTENT - labelWidth - 12, normal, TEXT).forEach((line, index) => {
      room(LINE);
      if (index === 0) {
        write(clean(label), MARGIN, normal, TEXT);
        write(":", MARGIN + labelWidth, normal, TEXT);
      }
      write(line, MARGIN + labelWidth + 12, normal, TEXT);
      y -= LINE;
    });
  }

  for (const section of report.sections) {
    y -= 16;
    const heading = wrap(clean(section.heading), CONTENT, bold, TEXT + 0.5);
    const lines = (section.lines ?? []).flatMap((line) => wrap(clean(line), CONTENT, normal, TEXT));
    const table = section.table && layTable(section.table);
    // The heading stays with what comes first under it.
    room(heading.length * LINE + (table ? table.first : LINE));
    for (const line of heading) {
      write(line, MARGIN, bold, TEXT + 0.5);
      y -= LINE;
    }
    if (table) {
      y += LINE - 8;
      table.draw();
      // The first line under a table sits as far below it as a heading's first line.
      if (lines.length) y -= LINE;
    }
    for (const line of lines) {
      room(LINE);
      write(line, MARGIN, normal, TEXT);
      y -= LINE;
    }
  }

  /** One bordered cell whose top is at `y`, its lines in the middle. */
  function drawCell(
    x: number,
    width: number,
    height: number,
    lines: string[],
    font: PDFFont,
    align: WhatIfReportColumn["align"],
    fill?: typeof HEAD_FILL,
  ) {
    page.drawRectangle({
      x,
      y: y - height,
      width,
      height,
      color: fill,
      borderWidth: 0.5,
      borderColor: BLACK,
    });
    const top = (height - lines.length * CELL_LINE) / 2;
    lines.forEach((line, row) => {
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
  }

  /** The widest word of a cell: a number or a word is only broken when nothing else fits. */
  function longestWord(text: string, font: PDFFont) {
    const words = clean(text).split(/\s+/);
    return Math.max(...words.map((word) => font.widthOfTextAtSize(word, CELL))) + PAD * 2;
  }

  /**
   * Widens the columns too narrow for their widest word, taking the room from the columns that
   * have some to spare, as far as it goes.
   */
  function fitWidths(widths: number[], needs: number[]) {
    const short = widths.reduce(
      (total, width, index) => total + Math.max(needs[index] - width, 0),
      0,
    );
    const spare = widths.reduce(
      (total, width, index) => total + Math.max(width - needs[index], 0),
      0,
    );
    if (!short || !spare) return widths;
    const taken = Math.min(short, spare);
    return widths.map((width, index) =>
      width < needs[index]
        ? width + ((needs[index] - width) / short) * taken
        : width - ((width - needs[index]) / spare) * taken,
    );
  }

  /** Measures a table; `draw` writes it from `y`, `first` is the height of its head and first row. */
  function layTable(table: WhatIfReportTable) {
    const { columns } = table;
    const share = columns.reduce((total, column) => total + column.width, 0);
    const widths = fitWidths(
      columns.map((column) => (column.width / share) * CONTENT),
      columns.map((column, index) =>
        Math.max(
          longestWord(column.label, bold),
          ...table.rows.map((row, at) =>
            longestWord(row[index], table.summaryRows?.includes(at) ? bold : normal),
          ),
        ),
      ),
    );
    const lefts = widths.map(
      (_, index) => MARGIN + widths.slice(0, index).reduce((a, b) => a + b, 0),
    );
    const fit = (text: string, width: number, font: PDFFont) =>
      wrap(clean(text), width - PAD * 2, font, CELL);
    const heightOf = (lines: string[][]) =>
      Math.max(...lines.map((cell) => cell.length)) * CELL_LINE + PAD * 2 - 2;

    // A group heading spans its columns; a column without a group spans both rows of the head.
    const groups: { start: number; end: number; label: string }[] = [];
    columns.forEach((column, index) => {
      const last = groups.at(-1);
      if (!column.group) return;
      if (last && last.end === index && last.label === column.group) last.end = index + 1;
      else groups.push({ start: index, end: index + 1, label: column.group });
    });
    const labels = columns.map((column, index) => fit(column.label, widths[index], bold));
    const groupLines = groups.map((group) =>
      fit(group.label, lefts[group.end - 1] + widths[group.end - 1] - lefts[group.start], bold),
    );
    const groupHeight = groups.length ? heightOf(groupLines) : 0;
    const labelHeight = heightOf(
      labels.filter((_, index) => !groups.length || columns[index].group),
    );
    const headHeight = Math.max(
      groupHeight + labelHeight,
      heightOf(labels.filter((_, index) => !columns[index].group)),
    );

    const drawHead = () => {
      columns.forEach((column, index) => {
        if (!column.group)
          drawCell(
            lefts[index],
            widths[index],
            headHeight,
            labels[index],
            bold,
            "center",
            HEAD_FILL,
          );
      });
      groups.forEach((group, index) => {
        const width = lefts[group.end - 1] + widths[group.end - 1] - lefts[group.start];
        drawCell(
          lefts[group.start],
          width,
          groupHeight,
          groupLines[index],
          bold,
          "center",
          HEAD_FILL,
        );
      });
      y -= groupHeight;
      columns.forEach((column, index) => {
        if (column.group)
          drawCell(
            lefts[index],
            widths[index],
            headHeight - groupHeight,
            labels[index],
            bold,
            "center",
            HEAD_FILL,
          );
      });
      y -= headHeight - groupHeight;
    };

    const rows = table.rows.map((texts, index) => {
      const summary = table.summaryRows?.includes(index) ?? false;
      const font = summary ? bold : normal;
      const lines = texts.map((text, column) => fit(text, widths[column], font));
      return { lines, font, summary, height: heightOf(lines) };
    });
    return {
      first: headHeight + (rows[0]?.height ?? 0),
      draw: () => {
        drawHead();
        for (const row of rows) {
          // A row never splits across pages; the next page repeats the table head.
          if (y - row.height < BOTTOM) {
            newPage();
            drawHead();
          }
          row.lines.forEach((cell, index) =>
            drawCell(
              lefts[index],
              widths[index],
              row.height,
              cell,
              row.font,
              columns[index].align,
              row.summary ? SUM_FILL : undefined,
            ),
          );
          y -= row.height;
        }
      },
    };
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
