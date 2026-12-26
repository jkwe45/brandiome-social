// The table by channel. A row never splits, the column names repeat on a new page
import { formatNumber, formatSigned } from './report.format';
import {
  Canvas,
  COLORS,
  CONTENT_WIDTH,
  PAGE,
  sectionTitle,
  SECTION_HEIGHT,
} from './report.pdf.canvas';
import { reportTexts, ReportTexts } from './report.texts';
import type { ChannelRow, ReportLang, ReportModel } from './report.types';

const WIDTHS = {
  channel: 144,
  followers: 68,
  views: 60,
  reactions: 54,
  comments: 52,
  posts: 37,
  note: 92,
};
type Column = keyof typeof WIDTHS;
const COLUMNS = Object.keys(WIDTHS) as Column[];
const NUMBERS: Column[] = [
  'followers',
  'views',
  'reactions',
  'comments',
  'posts',
];
const HEADER_HEIGHT = 20;
const HEAD = { size: 7.8, color: COLORS.muted };
const NAME = { font: 'bold' as const, size: 9.2 };
const SMALL = { size: 7.8, color: COLORS.muted };
const NOTE_GAP = 8;

const left = (column: Column) =>
  PAGE.margin +
  COLUMNS.slice(0, COLUMNS.indexOf(column)).reduce(
    (all, one) => all + WIDTHS[one],
    0
  );
const right = (column: Column) => left(column) + WIDTHS[column];

const drawHead = (canvas: Canvas, texts: ReportTexts) => {
  COLUMNS.forEach((column) => {
    const numeric = NUMBERS.includes(column);
    canvas.put(
      texts.table[column],
      numeric
        ? right(column)
        : left(column) + (column === 'note' ? NOTE_GAP : 0),
      canvas.y,
      { ...HEAD, ...(numeric ? { align: 'right' as const } : {}) }
    );
  });
  canvas.rule(canvas.y + 13);
  canvas.y += HEADER_HEIGHT;
};

const prepare = (canvas: Canvas, texts: ReportTexts, row: ChannelRow) => {
  const name = canvas.lines(row.name, WIDTHS.channel - 8, NAME, 2);
  const names = name.length
    ? name
    : canvas.lines(row.network, WIDTHS.channel - 8, NAME, 1);
  const note =
    row.status === 'ok'
      ? []
      : canvas.lines(
          texts.status[row.status],
          WIDTHS.note - NOTE_GAP,
          SMALL,
          3
        );
  return {
    row,
    names,
    note,
    height: Math.max(names.length * 12 + 12, note.length * 10.5) + 14,
  };
};

const drawRow = (
  canvas: Canvas,
  lang: ReportLang,
  texts: ReportTexts,
  { row, names, note, height }: ReturnType<typeof prepare>
) => {
  const top = canvas.y + 2;
  const x = left('channel');
  const used = canvas.block(names, x, top, NAME, 12);
  canvas.put(row.network, x, top + used + 1, {
    ...SMALL,
    width: WIDTHS.channel - 8,
  });
  NUMBERS.forEach((column) => {
    const value = row[column as 'views'];
    const known = value !== undefined;
    const text = known ? formatNumber(lang, value) : texts.noData;
    const style = canvas.fit(
      text,
      WIDTHS[column] - 5,
      known ? { size: 9.2 } : SMALL
    );
    canvas.put(text, right(column), top + (known ? 0 : 1), {
      ...style,
      align: 'right',
    });
  });
  if (row.followersChange !== undefined) {
    canvas.put(
      formatSigned(lang, row.followersChange),
      right('followers'),
      top + 13,
      { ...SMALL, align: 'right' }
    );
  }
  canvas.block(note, left('note') + NOTE_GAP, top + 1, SMALL, 10.5);
  canvas.y += height;
  canvas.rule(canvas.y - 7);
};

export const drawTable = (canvas: Canvas, model: ReportModel) => {
  const texts = reportTexts(model.lang);
  const rows = model.rows.map((row) => prepare(canvas, texts, row));
  canvas.ensure(SECTION_HEIGHT + HEADER_HEIGHT + (rows[0]?.height ?? 16));
  sectionTitle(canvas, texts.sections.channels);
  if (!rows.length) {
    canvas.put(texts.table.empty, PAGE.margin, canvas.y, {
      size: 10,
      color: COLORS.muted,
      width: CONTENT_WIDTH,
    });
    canvas.y += 36;
    return;
  }
  drawHead(canvas, texts);
  rows.forEach((row) => {
    if (canvas.ensure(row.height)) {
      sectionTitle(canvas, texts.sections.continued(texts.sections.channels));
      drawHead(canvas, texts);
    }
    drawRow(canvas, model.lang, texts, row);
  });
  canvas.y += 24;
};
