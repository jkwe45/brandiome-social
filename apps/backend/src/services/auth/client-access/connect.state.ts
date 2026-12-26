import { HttpException } from '@nestjs/common';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';
import { ClientAccessService } from '@gitroom/nestjs-libraries/database/prisma/client-access/client.access.service';

// who asked for a connection, the callback itself has nobody signed in
export const rememberConnectMember = (
  state: string,
  userId: string,
  refresh?: string
) =>
  ioRedis.set(
    `member:${state}`,
    JSON.stringify({ userId, refresh }),
    'EX',
    3600
  );

const refused = () =>
  new HttpException('Your access does not include this action', 403);

// For a limited member the answer is the one channel they may reconnect. Read
// at the callback, so a limit set after the sign-in started counts
export const lockedReconnect = async (
  access: ClientAccessService,
  state: string,
  organizationId: string,
  provider?: string
) => {
  const stored = await ioRedis.get(`member:${state}`);
  if (!stored) {
    return undefined;
  }

  const { userId, refresh } = JSON.parse(stored);
  const { member, scope } = await access.membership(userId, organizationId);
  if (!member) {
    throw refused();
  }
  if (!scope) {
    return undefined;
  }
  if (!refresh || !provider) {
    throw refused();
  }

  await access.assertReconnect(organizationId, scope, provider, refresh);
  return String(refresh);
};
