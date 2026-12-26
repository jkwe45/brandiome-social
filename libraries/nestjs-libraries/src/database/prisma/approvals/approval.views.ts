import { fileKey, parseMedia } from './approval.hash';

export const approvalUrl = (token: string) =>
  `${process.env.FRONTEND_URL}/approve/${token}`;

// a path on the disk of the server is answered as its public address
const publicPath = (path: string) => {
  const key = fileKey(path);
  return key === path
    ? path
    : `${process.env.FRONTEND_URL}/${process.env.NEXT_PUBLIC_UPLOAD_STATIC_DIRECTORY}${key}`;
};

// only what is needed to show a file
export const mediaView = (image?: string | null) =>
  parseMedia(image)
    .filter((item) => typeof item?.path === 'string')
    .map(({ path, alt, thumbnail, thumbnailTimestamp }) => ({
      path: publicPath(path),
      ...(alt ? { alt } : {}),
      ...(thumbnail ? { thumbnail } : {}),
      ...(thumbnailTimestamp !== undefined && thumbnailTimestamp !== null
        ? { thumbnailTimestamp }
        : {}),
    }));
