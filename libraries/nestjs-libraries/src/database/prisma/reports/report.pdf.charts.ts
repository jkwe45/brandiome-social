// Bars per day, drawn as vectors. A day without data has no bar, a real 0 has
// a mark on the base line
import { formatDay, formatNumber } from './report.format';
import {
  Canvas,
  COLORS,
  CONTENT_WIDTH,
  PAGE,
  sectionTitle,
  SECTION_HEIGHT,
} from './report.pdf.canvas';
import { reportTexts } from './report.texts';
import type { ReportLang, ReportModel, Series } from './report.types';

const PLOT = 58;
const GAP = 14;
const CAPTION = { size: 8, color: COLORS.muted };

const drawBars = (canvas: Canvas, series: Series, top: number) => {
  const max = Math.max(1, ...series.values.map((value) => value ?? 0));
  const step = CONTENT_WIDTH / series.days.length;
  const bar = Math.min(step * 0.66, 26);
  canvas.rule(top);
  series.values.forEach((value, index) => {
    if (value === undefined) {
      return;
    }
    const height = value ? Math.max((value / max) * PLOT, 1.5) : 0.8;
    canvas.doc
      .rect(
        PAGE.margin + index * step + (step - bar) / 2,
        top + PLOT - height,
        bar,
        height
      )
      .fill(value ? COLORS.accent : COLORS.muted);
  });
  canvas.rule(top + PLOT);
};

const drawDates = (
  canvas: Canvas,
  lang: ReportLang,
  series: Series,
  y: number
) => {
  const last = series.days.length - 1;
  const step = CONTENT_WIDTH / series.days.length;
  canvas.put(formatDay(lang, series.days[0]), PAGE.margin, y, CAPTION);
  const middle = Math.floor(last / 2);
  const label = formatDay(lang, series.days[middle]);
  canvas.put(
    label,
    PAGE.margin + (middle + 0.5) * step - canvas.width(label, CAPTION) / 2,
    y,
    CAPTION
  );
  canvas.put(formatDay(lang, series.days[last]), PAGE.width - PAGE.margin, y, {
    ...CAPTION,
    align: 'right',
  });
};

interface Chart {
  title: string;
  series: Series;
  caption: string[];
}

const chartHeight = (chart: Chart) =>
  18 + PLOT + 18 + chart.caption.length * 11;

const drawChart = (canvas: Canvas, lang: ReportLang, chart: Chart) => {
  const max = Math.max(...chart.series.values.map((value) => value ?? 0));
  canvas.put(chart.title, PAGE.margin, canvas.y, { font: 'bold', size: 9.5 });
  canvas.put(
    reportTexts(lang).chart.max(formatNumber(lang, max)),
    PAGE.width - PAGE.margin,
    canvas.y + 1,
    { ...CAPTION, align: 'right' }
  );
  const top = canvas.y + 18;
  drawBars(canvas, chart.series, top);
  drawDates(canvas, lang, chart.series, top + PLOT + 5);
  canvas.block(chart.caption, PAGE.margin, top + PLOT + 18, CAPTION, 11);
  canvas.y += chartHeight(chart) + GAP;
};

export const drawCharts = (canvas: Canvas, model: ReportModel) => {
  const texts = reportTexts(model.lang);
  const { posts, views } = model.charts;
  const charts: Chart[] = [
    ...(posts
      ? [{ title: texts.chart.posts, series: posts, caption: [] }]
      : []),
    ...(views
      ? [
          {
            title: texts.chart.views,
            series: views,
            caption: views.channels
              ? canvas.lines(
                  texts.chart.viewsFrom(views.channels.join(', ')),
                  CONTENT_WIDTH,
                  CAPTION,
                  3
                )
              : [],
          },
        ]
      : []),
  ];
  if (!charts.length) {
    return;
  }
  canvas.ensure(SECTION_HEIGHT + chartHeight(charts[0]));
  sectionTitle(canvas, texts.sections.charts);
  charts.forEach((chart) => {
    if (canvas.ensure(chartHeight(chart))) {
      sectionTitle(canvas, texts.sections.continued(texts.sections.charts));
    }
    drawChart(canvas, model.lang, chart);
  });
  canvas.y += 12;
};
