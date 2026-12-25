import { NextFunction, Request, Response, raw } from 'express';
import { MAX_BODY_BYTES } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.body';

const parser = raw({ type: '*/*', limit: MAX_BODY_BYTES });

// Keeps the bytes of a notification as they came, whatever their type: the
// signature is checked before anything else reads them
export const rawFormBody = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  parser(req, res, (err?: unknown) => {
    if (!err && Buffer.isBuffer(req.body)) {
      (req as Request & { rawBody?: Buffer }).rawBody = req.body;
    }
    next(err);
  });
};
