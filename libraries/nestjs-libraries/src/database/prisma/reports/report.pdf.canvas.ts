// The page: fonts, colours and text that never leaves its box
import PDFDocument from 'pdfkit';
import { cleanText } from './report.clean';

export const PAGE = { width: 595.28, height: 841.89, margin: 44 };
export const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;
// content stops here, the footer is below
export const CONTENT_BOTTOM = PAGE.height - 58;

export const COLORS = {
  text: '#0c1018',
  muted: '#5a6272',
  line: '#dadee6',
  accent: '#3a36f0',
  panel: '#f5f6f8',
};

const MAX_TEXT = 4000;

const FONT_FILES = {
  regular: '@expo-google-fonts/onest/400Regular/Onest_400Regular.ttf',
  bold: '@expo-google-fonts/onest/600SemiBold/Onest_600SemiBold.ttf',
  heading: '@expo-google-fonts/geologica/600SemiBold/Geologica_600SemiBold.ttf',
};

export type FontName = keyof typeof FONT_FILES;

export interface TextStyle {
  font?: FontName;
  size: number;
  color?: string;
}

interface FontKit {
  hasGlyphForCodePoint: (codePoint: number) => boolean;
}

export const createDocument = (options: PDFKit.PDFDocumentOptions) => {
  const paths = Object.fromEntries(
    Object.entries(FONT_FILES).map(([name, file]) => [
      name,
      require.resolve(file),
    ])
  ) as Record<FontName, string>;
  // the font of the constructor keeps the standard fonts out of the file
  const doc = new PDFDocument({
    ...options,
    size: 'A4',
    margin: 0,
    bufferPages: true,
    font: paths.regular,
  });
  Object.entries(paths).forEach(([name, path]) => doc.registerFont(name, path));
  return doc;
};

export class Canvas {
  y = PAGE.margin;

  constructor(readonly doc: PDFKit.PDFDocument) {}

  private use(style: TextStyle) {
    this.doc.font(style.font ?? 'regular').fontSize(style.size);
  }

  clean(value: string, style: TextStyle) {
    this.use(style);
    // pdfkit keeps the parsed font here, it knows which characters it has
    const font = (this.doc as unknown as { _font: { font: FontKit } })._font
      .font;
    // more than any box of a report can show
    return cleanText(String(value ?? '').slice(0, MAX_TEXT), (code) =>
      font.hasGlyphForCodePoint(code)
    );
  }

  width(value: string, style: TextStyle) {
    this.use(style);
    return this.doc.widthOfString(value);
  }

  // how many first characters fit together with what follows them. The steps
  // are few: the library keeps the layout of every string it has measured
  private fitting(
    letters: string[],
    width: number,
    style: TextStyle,
    tail = ''
  ) {
    const fits = (count: number) =>
      this.width(`${letters.slice(0, count).join('')}${tail}`, style) <= width;
    let low = 0;
    let high = 1;
    while (high <= letters.length && fits(high)) {
      low = high;
      high *= 2;
    }
    high = Math.min(high - 1, letters.length);
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (fits(middle)) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    return low;
  }

  // the longest beginning of a word that fits, never nothing
  private cut(word: string, width: number, style: TextStyle) {
    const letters = Array.from(word);
    const count = Math.max(1, this.fitting(letters, width, style));
    return [letters.slice(0, count).join(''), letters.slice(count).join('')];
  }

  private ellipsis(line: string, width: number, style: TextStyle) {
    const letters = Array.from(line);
    const count = this.fitting(letters, width, style, '…');
    return `${letters.slice(0, count).join('').trimEnd()}…`;
  }

  // cleaned text in lines that fit, the last one ends with … when cut
  lines(value: string, width: number, style: TextStyle, max = 100): string[] {
    const words = this.clean(value, style).split(' ').filter(Boolean);
    const lines: string[] = [];
    let line = '';
    while (words.length && lines.length <= max) {
      const word = words.shift()!;
      const joined = line ? `${line} ${word}` : word;
      if (this.width(joined, style) <= width) {
        line = joined;
      } else if (line) {
        lines.push(line);
        line = '';
        words.unshift(word);
      } else {
        const [head, tail] = this.cut(word, width, style);
        lines.push(head);
        words.unshift(...(tail ? [tail] : []));
      }
    }
    const all = line ? [...lines, line] : lines;
    return all.length > max
      ? [...all.slice(0, max - 1), this.ellipsis(all[max - 1], width, style)]
      : all;
  }

  // cleaned text cut to one line, also in the middle of a word
  line(value: string, width: number, style: TextStyle) {
    const text = this.clean(value, style);
    return this.width(text, style) <= width
      ? text
      : this.ellipsis(text, width, style);
  }

  // the largest size, down to a floor, at which a number fits
  fit(text: string, width: number, style: TextStyle, floor = 6) {
    let size = style.size;
    while (size > floor && this.width(text, { ...style, size }) > width) {
      size -= 0.5;
    }
    return { ...style, size };
  }

  // one line at a place, `align: 'right'` ends it at x
  put(
    value: string,
    x: number,
    y: number,
    style: TextStyle & { align?: 'right'; width?: number }
  ) {
    const text = style.width
      ? this.line(value, style.width, style)
      : this.clean(value, style);
    if (!text) {
      return 0;
    }
    const width = this.width(text, style);
    this.doc.fillColor(style.color ?? COLORS.text);
    this.doc.text(text, style.align === 'right' ? x - width : x, y, {
      lineBreak: false,
    });
    return width;
  }

  // lines one under another, returns the height they took
  block(
    lines: string[],
    x: number,
    y: number,
    style: TextStyle,
    leading = style.size * 1.4
  ) {
    lines.forEach((line, index) =>
      this.put(line, x, y + index * leading, style)
    );
    return lines.length * leading;
  }

  rule(y: number, x = PAGE.margin, width = CONTENT_WIDTH) {
    this.doc
      .moveTo(x, y)
      .lineTo(x + width, y)
      .lineWidth(0.6)
      .strokeColor(COLORS.line)
      .stroke();
  }

  addPage() {
    this.doc.addPage();
    this.y = PAGE.margin;
  }

  fits(height: number) {
    return this.y + height <= CONTENT_BOTTOM;
  }

  // starts a new page when the next piece does not fit, true if it did
  ensure(height: number) {
    if (this.fits(height)) {
      return false;
    }
    this.addPage();
    return true;
  }
}

export const SECTION_HEIGHT = 30;

export const sectionTitle = (canvas: Canvas, title: string) => {
  canvas.put(title, PAGE.margin, canvas.y, {
    font: 'heading',
    size: 13.5,
    width: CONTENT_WIDTH,
  });
  canvas.y += SECTION_HEIGHT;
};
