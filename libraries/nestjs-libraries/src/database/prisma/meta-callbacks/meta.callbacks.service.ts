import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { PostsService } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.service';

// The Meta apps that call back, and the providers connected through each.
// Instagram standalone is a different Meta app and is not covered
const metaApps = {
  threads: { secretEnv: 'THREADS_APP_SECRET', providers: ['threads'] },
  facebook: {
    secretEnv: 'FACEBOOK_APP_SECRET',
    providers: ['facebook', 'instagram'],
  },
};

const hmac = (secret: string, data: string) =>
  createHmac('sha256', secret).update(data).digest();

const matches = (signature: string, expected: Buffer) => {
  const given = Buffer.from(signature, 'base64url');
  return given.length === expected.length && timingSafeEqual(given, expected);
};

// keeps the confirmation codes apart from everything else the secret signs
const statusSignature = (secret: string, data: string) =>
  hmac(secret, `meta-data-deletion:${data}`);

@Injectable()
export class MetaCallbacksService {
  private _logger = new Logger(MetaCallbacksService.name);

  constructor(
    private _integrationService: IntegrationService,
    private _postsService: PostsService
  ) {}

  async deauthorize(app: string, signedRequest: unknown) {
    const { providers, userId } = this.verify(app, signedRequest);
    const channels = (await this.getChannels(providers, userId)).filter(
      (channel) => !channel.deletedAt
    );

    await this.forEachChannel(channels, async (channel) => {
      // true only for the call that flags it, a retry does not notify again
      if (
        await this._integrationService.refreshNeeded(
          channel.organizationId,
          channel.id
        )
      ) {
        await this._integrationService
          .informAboutRefreshError(channel.organizationId, channel)
          .catch(() =>
            this._logger.warn(`Could not notify about channel ${channel.id}`)
          );
      }
    });
  }

  async deleteData(app: string, signedRequest: unknown) {
    const { providers, userId, issuedAt } = this.verify(app, signedRequest);
    const code = this.confirmationCode(app, issuedAt);
    // deleted channels too: a replaced one can still hold a token
    const channels = await this.getChannels(providers, userId);

    await this.forEachChannel(channels, async ({ id, organizationId }) => {
      // the stored tokens and comments go first
      await this._integrationService.deleteChannel(organizationId, id);
      for (const { group } of await this._integrationService.getPostsForChannel(
        organizationId,
        id
      )) {
        await this._postsService.deletePost(organizationId, group);
      }
      // last: a retry only finds the channel while the steps above can fail
      await this._integrationService.erasePlatformData(organizationId, id);
    });

    const base = (process.env.NEXT_PUBLIC_BACKEND_URL || '').replace(/\/+$/, '');
    return {
      url: `${base}/meta-callbacks/status/${code}`,
      confirmation_code: code,
    };
  }

  // Stateless: a code this server signed stands for a finished request
  status(code: string) {
    const [data, signature, ...rest] = code.split('.');
    const secret = process.env.JWT_SECRET;
    if (
      !secret ||
      !signature ||
      rest.length ||
      !matches(signature, statusSignature(secret, data))
    ) {
      throw new HttpException('Not Found', HttpStatus.NOT_FOUND);
    }

    const [, issuedAt] = Buffer.from(data, 'base64url').toString().split(':');
    return {
      status: 'completed',
      requestedAt: new Date(+issuedAt * 1000).toISOString(),
      message:
        'The data deletion request was processed. For channels connected with this account we removed the access tokens, synced comments, automation history and saved plug data; erased the channel name, picture, profile, platform ids, permissions and settings; cleared published post ids, links and platform error messages; and deleted their posts from the workspace. We keep the text, media and settings of those posts as deleted records, the opt-outs from automated messages, and a one-way hash of the account id that prevents abuse of the free plan.',
    };
  }

  private confirmationCode(app: string, issuedAt: number) {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new HttpException(
        'Internal Server Error',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
    const data = Buffer.from(`${app}:${issuedAt}`).toString('base64url');
    return `${data}.${statusSignature(secret, data).toString('base64url')}`;
  }

  // Meta's signed_request: <HMAC of the encoded payload>.<encoded payload>
  private verify(app: string, signedRequest: unknown) {
    if (!Object.prototype.hasOwnProperty.call(metaApps, app)) {
      throw new HttpException('Not Found', HttpStatus.NOT_FOUND);
    }
    const { secretEnv, providers } = metaApps[app as keyof typeof metaApps];
    const refused = new HttpException('Bad Request', HttpStatus.BAD_REQUEST);
    const secret = process.env[secretEnv];
    const [signature, payload, ...rest] =
      typeof signedRequest === 'string' ? signedRequest.split('.') : [];

    if (
      !secret ||
      !payload ||
      rest.length ||
      !matches(signature, hmac(secret, payload))
    ) {
      throw refused;
    }

    let data: any;
    try {
      data = JSON.parse(
        Buffer.from(payload, 'base64url')
          .toString()
          // an id sent as a number can be longer than a JSON number keeps
          .replace(/("user_id"\s*:\s*)(\d+)/, '$1"$2"')
      );
    } catch {
      throw refused;
    }

    if (
      data?.algorithm !== 'HMAC-SHA256' ||
      typeof data.user_id !== 'string' ||
      !/^\d{1,32}$/.test(data.user_id) ||
      !Number.isSafeInteger(data.issued_at)
    ) {
      throw refused;
    }

    return {
      providers,
      userId: data.user_id as string,
      issuedAt: data.issued_at as number,
    };
  }

  private async getChannels(providers: string[], userId: string) {
    const channels = await this._integrationService.getChannelsOfAccount(
      providers,
      userId
    );
    if (!channels.length) {
      this._logger.warn(
        `Meta callback: no channel matches the account (${providers.join(', ')})`
      );
    }
    return channels;
  }

  // One failing channel does not stop the others. The error at the end makes
  // Meta see the request as not done
  private async forEachChannel<T extends { id: string }>(
    channels: T[],
    run: (channel: T) => Promise<void>
  ) {
    let failed = false;
    for (const channel of channels) {
      try {
        await run(channel);
      } catch (err: any) {
        failed = true;
        // only the class of the error: messages can carry account data
        this._logger.error(
          `Meta callback failed for channel ${channel.id}: ${err?.name}`
        );
      }
    }
    if (failed) {
      throw new HttpException(
        'Internal Server Error',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }
}
