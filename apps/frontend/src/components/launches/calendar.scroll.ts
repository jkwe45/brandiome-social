// Minutes of the day the week and day calendars open at: an hour before now,
// or the first post if it is earlier
export const openingMinutes = (now: number, posts: number[]) =>
  Math.max(0, Math.min(now - 60, ...posts));
