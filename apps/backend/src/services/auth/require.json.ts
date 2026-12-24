// A form on another site can post with the visitor's cookie, but it cannot
// send a JSON content type without the browser asking CORS first
export const requireJson = (
  req: { method: string; headers: Record<string, unknown> },
  res: { status: (code: number) => { json: (body: unknown) => unknown } },
  next: () => void
) => {
  const type = String(req.headers['content-type'] || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (
    (req.method === 'POST' || req.method === 'PUT') &&
    type !== 'application/json'
  ) {
    return res.status(415).json({ message: 'Expected application/json' });
  }
  next();
};
