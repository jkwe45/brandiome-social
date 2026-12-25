import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);

// Meta dates a daily value by the moment its day ends (midnight Pacific time,
// 07:00 or 08:00 UTC), so the data belongs to the day before
export const metaDay = (endTime: string) =>
  dayjs.utc(endTime).subtract(1, 'day').format('YYYY-MM-DD');
