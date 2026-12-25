import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { ValidationPipe } from '@nestjs/common';
import {
  AnalyticsPostMetricsDto,
  AnalyticsPostsDto,
} from '@gitroom/nestjs-libraries/dtos/analytics/analytics.dto';

const pipe = new ValidationPipe({ transform: true });
const read = (metatype: any, value: object) =>
  pipe.transform(value, { type: 'query', metatype });

describe('analytics queries', () => {
  it('accept the offered ranges only', async () => {
    await expect(
      read(AnalyticsPostsDto, { date: '30' })
    ).resolves.toMatchObject({ date: 30 });
    await expect(read(AnalyticsPostsDto, { date: '365' })).rejects.toThrow();
  });

  it('load numbers for no more than a page of posts', async () => {
    const ids = (count: number) =>
      Array.from({ length: count }, (_, i) => `p${i}`).join(',');
    await expect(
      read(AnalyticsPostMetricsDto, { date: '7', ids: ids(10) })
    ).resolves.toMatchObject({ ids: expect.arrayContaining(['p0', 'p9']) });
    await expect(
      read(AnalyticsPostMetricsDto, { date: '7', ids: ids(11) })
    ).rejects.toThrow();
  });
});
