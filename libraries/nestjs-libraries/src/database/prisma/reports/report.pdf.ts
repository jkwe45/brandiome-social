// Draws a report. No network and no database: a plain object in, a PDF out.
// White label: nothing in the file names the software that made it
import { formatDate } from './report.format';
import { Canvas, COLORS, createDocument, PAGE } from './report.pdf.canvas';
import { drawCharts } from './report.pdf.charts';
import { drawHeader, drawSummary, drawTiles } from './report.pdf.header';
import { drawNotes, drawPosts } from './report.pdf.posts';
import { drawTable } from './report.pdf.table';
import { reportTexts } from './report.texts';
import type { ReportModel } from './report.types';
import { cleanText } from './report.clean';

const metadata = (model: ReportModel) => {
  const texts = reportTexts(model.lang);
  // emoji are fine in file properties, control characters are not
  const plain = (value: string) => cleanText(value, () => true);
  const agency = plain(model.agency);
  return {
    Title: `${texts.title}: ${plain(model.subject)}, ${formatDate(
      model.lang,
      model.from
    )} – ${formatDate(model.lang, model.to)}`,
    Author: agency,
    // the library would write its own name here
    Creator: agency,
    Producer: agency,
    CreationDate: model.generatedAt,
  };
};

const drawFooters = (canvas: Canvas, model: ReportModel) => {
  const texts = reportTexts(model.lang);
  const { count } = canvas.doc.bufferedPageRange();
  const style = { size: 8, color: COLORS.muted };
  for (let index = 0; index < count; index++) {
    canvas.doc.switchToPage(index);
    const y = PAGE.height - 36;
    canvas.rule(y - 9);
    canvas.put(model.agency, PAGE.margin, y, { ...style, width: 360 });
    canvas.put(texts.page(index + 1, count), PAGE.width - PAGE.margin, y, {
      ...style,
      align: 'right',
    });
  }
};

const draw = (canvas: Canvas, model: ReportModel) => {
  drawHeader(canvas, model);
  drawTiles(canvas, model);
  drawSummary(canvas, model);
  drawCharts(canvas, model);
  drawTable(canvas, model);
  drawPosts(canvas, model);
  drawNotes(canvas, model);
  drawFooters(canvas, model);
};

export const renderReportPdf = (model: ReportModel): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const doc = createDocument({
      info: metadata(model),
      lang: model.lang,
      displayTitle: true,
      pdfVersion: '1.7',
    } as PDFKit.PDFDocumentOptions);
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      draw(new Canvas(doc), model);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
