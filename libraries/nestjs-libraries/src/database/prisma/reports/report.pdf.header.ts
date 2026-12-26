// The top of the first page: who, about whom, when, and the main numbers
import {
  formatDate,
  formatNumber,
  formatPercent,
  formatSigned,
} from './report.format';
import {
  Canvas,
  COLORS,
  CONTENT_WIDTH,
  PAGE,
  sectionTitle,
  SECTION_HEIGHT,
} from './report.pdf.canvas';
import { ReportTexts, reportTexts } from './report.texts';
import type { MetricSum, ReportModel } from './report.types';

const LOGO_BOX = { width: 180, height: 52 };

const drawBrand = (canvas: Canvas, model: ReportModel) => {
  if (!model.logo) {
    canvas.put(model.agency, PAGE.margin, canvas.y, {
      font: 'heading',
      size: 15,
      width: 320,
    });
    return 18;
  }
  // pdfkit reads the size of a picture here, the types do not list it
  const image = (canvas.doc as any).openImage(model.logo);
  const scale = Math.min(
    LOGO_BOX.width / image.width,
    LOGO_BOX.height / image.height,
    1
  );
  const height = image.height * scale;
  canvas.doc.image(model.logo, PAGE.margin, canvas.y, {
    width: image.width * scale,
    height,
  });
  return Math.max(height, 18);
};

export const drawHeader = (canvas: Canvas, model: ReportModel) => {
  const texts = reportTexts(model.lang);
  canvas.put(
    texts.made(formatDate(model.lang, model.generatedAt)),
    PAGE.width - PAGE.margin,
    canvas.y + 3,
    { size: 9, color: COLORS.muted, align: 'right' }
  );
  canvas.y += drawBrand(canvas, model) + 24;

  canvas.put(texts.title, PAGE.margin, canvas.y, {
    font: 'bold',
    size: 10.5,
    color: COLORS.accent,
  });
  canvas.y += 19;
  const style = { font: 'heading' as const, size: 26 };
  const subject = canvas.lines(model.subject, CONTENT_WIDTH, style, 2);
  canvas.y += canvas.block(
    subject.length ? subject : ['—'],
    PAGE.margin,
    canvas.y,
    style,
    31
  );
  canvas.put(
    texts.period(
      formatDate(model.lang, model.from),
      formatDate(model.lang, model.to),
      model.days
    ),
    PAGE.margin,
    canvas.y + 4,
    { size: 10.5, color: COLORS.muted }
  );
  canvas.y += 40;
};

interface Tile {
  label: string;
  value?: number;
  change: string;
  notes: string[];
}

const changeOf = (
  model: ReportModel,
  texts: ReportTexts,
  current: number,
  previous: number
) => {
  if (current === previous) {
    return texts.tiles.noChange;
  }
  const percent = formatPercent(model.lang, current, previous);
  const diff = formatSigned(model.lang, current - previous);
  return percent ? `${diff} (${percent})` : diff;
};

const metricTile = (
  model: ReportModel,
  texts: ReportTexts,
  label: string,
  sum: MetricSum
): Tile => ({
  label,
  value: sum.value,
  change: sum.compare
    ? changeOf(model, texts, sum.compare.current, sum.compare.previous)
    : texts.tiles.noPrevious,
  notes: [
    sum.value !== undefined && sum.reported < sum.total
      ? texts.tiles.ofChannels(sum.reported, sum.total)
      : '',
    sum.compare && sum.compare.channels < sum.reported
      ? texts.tiles.comparedIn(sum.compare.channels)
      : '',
  ].filter(Boolean),
});

const tilesOf = (model: ReportModel, texts: ReportTexts): Tile[] => {
  const { followers, posts } = model.tiles;
  const { change } = followers;
  return [
    {
      label: texts.tiles.followers,
      value: followers.value,
      change: change
        ? `${
            change.diff
              ? formatSigned(model.lang, change.diff)
              : texts.tiles.noChange
          } ${texts.tiles.changeForPeriod}`
        : texts.tiles.noPrevious,
      notes: [
        followers.value !== undefined && followers.reported < followers.total
          ? texts.tiles.ofChannels(followers.reported, followers.total)
          : '',
        change && change.channels < followers.reported
          ? texts.tiles.changeIn(change.channels)
          : '',
      ].filter(Boolean),
    },
    metricTile(model, texts, texts.tiles.views, model.tiles.views),
    metricTile(model, texts, texts.tiles.reactions, model.tiles.reactions),
    metricTile(model, texts, texts.tiles.comments, model.tiles.comments),
    {
      label: texts.tiles.posts,
      value: posts.value,
      change: changeOf(model, texts, posts.value, posts.previous),
      notes: [],
    },
  ];
};

const TILE_GAP = 7;
const TILE_WIDTH = (CONTENT_WIDTH - TILE_GAP * 4) / 5;
const TILE_PADDING = 8;
const INNER = TILE_WIDTH - TILE_PADDING * 2;
const CHANGE = { size: 8 };
const NOTE = { size: 7.2, color: COLORS.muted };

const measure = (canvas: Canvas, tile: Tile) => ({
  ...tile,
  changeLines:
    tile.value === undefined ? [] : canvas.lines(tile.change, INNER, CHANGE, 2),
  noteLines: tile.notes.flatMap((note) => canvas.lines(note, INNER, NOTE, 2)),
});

const drawTile = (
  canvas: Canvas,
  model: ReportModel,
  tile: ReturnType<typeof measure>,
  x: number,
  height: number
) => {
  const left = x + TILE_PADDING;
  canvas.doc.roundedRect(x, canvas.y, TILE_WIDTH, height, 7).fill(COLORS.panel);
  canvas.put(tile.label, left, canvas.y + 9, {
    size: 8.2,
    color: COLORS.muted,
    width: INNER,
  });
  if (tile.value === undefined) {
    canvas.put(reportTexts(model.lang).noData, left, canvas.y + 29, {
      size: 11,
      color: COLORS.muted,
      width: INNER,
    });
    canvas.block(tile.noteLines, left, canvas.y + 54, NOTE, 10);
    return;
  }
  const value = formatNumber(model.lang, tile.value);
  const style = canvas.fit(value, INNER, { font: 'heading', size: 20 });
  canvas.put(value, left, canvas.y + 24 + (20 - style.size) / 2, style);
  const used = canvas.block(tile.changeLines, left, canvas.y + 52, CHANGE, 11);
  canvas.block(tile.noteLines, left, canvas.y + 54 + used, NOTE, 10);
};

export const drawTiles = (canvas: Canvas, model: ReportModel) => {
  const texts = reportTexts(model.lang);
  const tiles = tilesOf(model, texts).map((tile) => measure(canvas, tile));
  const height =
    62 +
    Math.max(
      ...tiles.map((t) => t.changeLines.length * 11 + t.noteLines.length * 10)
    );
  tiles.forEach((tile, index) =>
    drawTile(
      canvas,
      model,
      tile,
      PAGE.margin + index * (TILE_WIDTH + TILE_GAP),
      height
    )
  );
  canvas.y += height + 7;
  const caption = { size: 7.5, color: COLORS.muted };
  canvas.y += canvas.block(
    canvas.lines(texts.tiles.compared, CONTENT_WIDTH, caption),
    PAGE.margin,
    canvas.y,
    caption
  );
  canvas.y += 24;
};

export const drawSummary = (canvas: Canvas, model: ReportModel) => {
  const texts = reportTexts(model.lang);
  const style = { size: 10.5 };
  const items = model.takeaways.map((line) =>
    canvas.lines(line, CONTENT_WIDTH - 16, style)
  );
  canvas.ensure(SECTION_HEIGHT + (items[0]?.length || 0) * 15);
  sectionTitle(canvas, texts.sections.summary);
  items.forEach((lines) => {
    canvas.ensure(lines.length * 15);
    canvas.doc.circle(PAGE.margin + 3, canvas.y + 6.5, 2).fill(COLORS.accent);
    canvas.y += canvas.block(lines, PAGE.margin + 16, canvas.y, style, 15) + 5;
  });
  canvas.y += 20;
};
