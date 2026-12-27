// cuts at a line or word boundary where there is one
export const splitText = (text: string, length: number): string[] => {
  const rest = text.trim();
  if (rest.length <= length) {
    return rest ? [rest] : [];
  }
  const head = rest.slice(0, length + 1);
  const boundary = Math.max(head.lastIndexOf('\n'), head.lastIndexOf(' '));
  const at = boundary > 0 ? boundary : length;
  return [rest.slice(0, at).trim(), ...splitText(rest.slice(at), length)];
};
