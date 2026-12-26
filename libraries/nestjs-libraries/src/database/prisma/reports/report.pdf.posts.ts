// The best posts and the notes about the numbers. Neither splits an item
import { hasLetters, safeLink } from './report.clean';
import { formatDate, formatNumber } from './report.format';
import {
  Canvas,
  COLORS,
  CONTENT_WIDTH,
  PAGE,
  sectionTitle,
  SECTION_HEIGHT,
} from './report.pdf.canvas';
import { reportTexts, ReportTexts } from './report.texts';
import type { PostData, ReportLang, ReportModel } from './report.types';

const META = { size: 8.5, color: COLORS.muted };
const BODY = { size: 9.8 };
const MAX_LINES = 3;

const numbers = (lang: ReportLang, texts: ReportTexts, post: PostData) => {
  const known = (['views', 'reactions', 'comments'] as const).filter(
    (code) => post.metrics[code] !== undefined
  );
  return known.length
    ? (['views', 'reactions', 'comments'] as const)
        .map(
          (code) =>
            `${texts.post[code]}: ${
              post.metrics[code] === undefined
                ? texts.noData
                : formatNumber(lang, post.metrics[code]!)
            }`
        )
        .join('  ·  ')
    : texts.post.none;
};

const prepare = (canvas: Canvas, texts: ReportTexts, post: PostData) => {
  const lines = canvas.lines(post.content, CONTENT_WIDTH, BODY, MAX_LINES);
  const body = lines.length
    ? lines
    : [hasLetters(post.content) ? texts.post.unreadable : texts.post.noText];
  return { post, body, height: 14 + body.length * 14 + 3 + 14 + 14 };
};

const drawPost = (
  canvas: Canvas,
  lang: ReportLang,
  texts: ReportTexts,
  { post, body, height }: ReturnType<typeof prepare>
) => {
  const date = formatDate(lang, post.date, { day: 'numeric', month: 'long' });
  canvas.put(`${date} · ${post.channel}`, PAGE.margin, canvas.y, {
    ...META,
    width: CONTENT_WIDTH,
  });
  const text = canvas.block(body, PAGE.margin, canvas.y + 14, BODY, 14);
  const y = canvas.y + 14 + text + 3;
  canvas.put(numbers(lang, texts, post), PAGE.margin, y, {
    ...META,
    width: CONTENT_WIDTH - 100,
  });
  const link = safeLink(post.url);
  if (link) {
    const width = canvas.put(texts.post.open, PAGE.width - PAGE.margin, y, {
      font: 'bold',
      size: 8.5,
      color: COLORS.accent,
      align: 'right',
    });
    canvas.doc.link(PAGE.width - PAGE.margin - width, y - 2, width, 13, link);
  }
  canvas.y += height;
  canvas.rule(canvas.y - 8);
};

export const postsTitle = (model: ReportModel) => {
  const { sections } = reportTexts(model.lang);
  // ranked by views and reactions, without them these are just the newest
  const ranked = model.posts.some(
    ({ metrics }) =>
      metrics.views !== undefined || metrics.reactions !== undefined
  );
  return ranked ? sections.posts : sections.newestPosts;
};

export const drawPosts = (canvas: Canvas, model: ReportModel) => {
  if (!model.posts.length) {
    return;
  }
  const texts = reportTexts(model.lang);
  const posts = model.posts.map((post) => prepare(canvas, texts, post));
  canvas.ensure(SECTION_HEIGHT + posts[0].height);
  const title = postsTitle(model);
  sectionTitle(canvas, title);
  posts.forEach((post) => {
    if (canvas.ensure(post.height)) {
      sectionTitle(canvas, texts.sections.continued(title));
    }
    drawPost(canvas, model.lang, texts, post);
  });
  canvas.y += 20;
};

export const drawNotes = (canvas: Canvas, model: ReportModel) => {
  const texts = reportTexts(model.lang);
  const style = { size: 8.8, color: COLORS.muted };
  const items = model.notes.map((note) =>
    canvas.lines(note, CONTENT_WIDTH - 12, style, 40)
  );
  const heights = items.map((lines) => lines.length * 12.5 + 5);
  const whole = heights.reduce((all, one) => all + one, SECTION_HEIGHT);
  // together on one page when it can be, never a heading alone
  canvas.ensure(whole <= 260 ? whole : SECTION_HEIGHT + heights[0]);
  sectionTitle(canvas, texts.sections.about);
  items.forEach((lines, index) => {
    if (canvas.ensure(heights[index])) {
      sectionTitle(canvas, texts.sections.continued(texts.sections.about));
    }
    canvas.doc.circle(PAGE.margin + 2, canvas.y + 5.5, 1.3).fill(COLORS.line);
    canvas.block(lines, PAGE.margin + 12, canvas.y, style, 12.5);
    canvas.y += heights[index];
  });
};
