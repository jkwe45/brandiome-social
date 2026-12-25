// A count a platform reported, undefined rather than 0 when it did not
export const followerCount = (value: unknown) =>
  value === undefined || value === null || value === ''
    ? undefined
    : Number.isFinite(Number(value))
    ? Number(value)
    : undefined;
