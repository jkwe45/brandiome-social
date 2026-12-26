// The header that names the downloaded file: plain ASCII for old clients and
// the real name, in any alphabet, for the others
const MAX_SUBJECT = 60;

const encode = (value: string) =>
  encodeURIComponent(value).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );

export const contentDisposition = (subject: string, date: string) => {
  const safe = Array.from(
    String(subject ?? '')
      .replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, '')
      .replace(/[\\/:*?"<>|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  )
    .slice(0, MAX_SUBJECT)
    .join('')
    .trim();
  const name = [safe, date].filter(Boolean).join(' ');
  return `attachment; filename="report-${date}.pdf"; filename*=UTF-8''${encode(
    name
  )}.pdf`;
};
