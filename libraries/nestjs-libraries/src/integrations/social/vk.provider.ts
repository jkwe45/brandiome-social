import { followerCount } from '@gitroom/nestjs-libraries/integrations/social/follower.count';
import {
  AnalyticsData,
  AuthTokenDetails,
  PostDetails,
  PostResponse,
  SocialProvider,
} from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';
import { makeSecureId } from '@gitroom/nestjs-libraries/services/make.secure.id';
import dayjs from 'dayjs';
import {
  BadBody,
  RefreshToken,
  SocialAbstract,
  ValidityMedia,
} from '@gitroom/nestjs-libraries/integrations/social.abstract';
import { createHash, randomBytes } from 'crypto';
import FormDataNew from 'form-data';
import mime from 'mime-types';
import { Integration } from '@prisma/client';
import { hasExtension } from '@gitroom/helpers/utils/has.extension';

// the latest version listed on dev.vk.com/ru/reference/versions
export const VK_API_VERSION = '5.199';

// wall.post takes up to 10 photos and videos
const VK_MAX_MEDIA = 10;

// VK does not execute a request it throttles (6, 9, 29) or fails with its own
// internal error (1, 10), and wall.post / createComment carry a guid, so these
// are safe to retry
const VK_RETRY_ERRORS = [1, 6, 9, 10, 29];

const VK_NO_ACCESS =
  'VK denied access. Check that VK granted this app the rights it needs (wall, photos, video) and that you are an administrator or editor of the page';

const VK_ERROR_MESSAGES: Record<number, string> = {
  7: VK_NO_ACCESS,
  14: 'VK asked for a captcha. Open vk.com, confirm you are not a robot and publish again',
  15: VK_NO_ACCESS,
  17: 'VK asks you to confirm your account. Sign in on vk.com and publish again',
  204: VK_NO_ACCESS,
  214: 'VK refused to publish on this wall. Check your rights and the daily posting limit',
  219: 'VK refused: an advertisement post was published too recently',
  222: 'VK forbids links in this post',
  224: 'VK refused: too many advertisement posts',
  704: 'VK requires two-factor authentication on your account to upload videos',
  13000: 'VK blocked the upload because of active community strikes',
};

export class VkProvider extends SocialAbstract implements SocialProvider {
  override maxConcurrentJob = 5; // VK limits are per user token
  identifier = 'vk';
  name = 'VK';
  isBetweenSteps = false;
  scopes = [
    'vkid.personal_info',
    'wall',
    'photos',
    'video',
  ];

  editor = 'normal' as const;
  maxLength() {
    return 2048;
  }

  override async checkValidity(
    posts: Array<ValidityMedia[]>
  ): Promise<string | true> {
    if (posts.some((media) => (media?.length || 0) > VK_MAX_MEDIA)) {
      return `VK allows up to ${VK_MAX_MEDIA} photos and videos per post`;
    }
    return true;
  }

  // the id of the wall the channel publishes to: a user id, or -groupId
  protected ownerId(id: string) {
    return id;
  }

  protected redirectUri() {
    const url = process?.env.FRONTEND_URL;
    return `${
      url?.indexOf('https') == -1 ? `https://redirectmeto.com/${url}` : url
    }/integrations/social/${this.identifier}`;
  }

  async refreshToken(refresh: string): Promise<AuthTokenDetails> {
    const [oldRefreshToken, device_id] = refresh.split('&&&&');
    const formData = new FormData();
    formData.append('grant_type', 'refresh_token');
    formData.append('refresh_token', oldRefreshToken);
    formData.append('client_id', process.env.VK_ID!);
    formData.append('device_id', device_id);
    formData.append('state', makeSecureId(32));
    formData.append('scope', this.scopes.join(' '));

    const { access_token, refresh_token, expires_in } = await (
      await this.fetch('https://id.vk.ru/oauth2/auth', {
        method: 'POST',
        body: formData,
      })
    ).json();

    const newFormData = new FormData();
    newFormData.append('client_id', process.env.VK_ID!);
    newFormData.append('access_token', access_token);

    const {
      user: { user_id, first_name, last_name, avatar },
    } = await (
      await this.fetch('https://id.vk.ru/oauth2/user_info', {
        method: 'POST',
        body: newFormData,
      })
    ).json();

    return {
      id: user_id,
      name: first_name + ' ' + last_name,
      accessToken: access_token,
      refreshToken: refresh_token + '&&&&' + device_id,
      expiresIn: dayjs().add(expires_in, 'seconds').unix() - dayjs().unix(),
      picture: avatar || '',
      username: first_name.toLowerCase(),
    };
  }

  async generateAuthUrl() {
    const state = makeSecureId(32);
    const codeVerifier = randomBytes(64).toString('base64url');
    const challenge = Buffer.from(
      createHash('sha256').update(codeVerifier).digest()
    )
      .toString('base64')
      .replace(/=*$/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');

    return {
      url:
        'https://id.vk.ru/authorize' +
        `?response_type=code` +
        `&client_id=${process.env.VK_ID}` +
        `&code_challenge_method=S256` +
        `&code_challenge=${challenge}` +
        `&redirect_uri=${encodeURIComponent(this.redirectUri())}` +
        `&state=${state}` +
        `&scope=${encodeURIComponent(this.scopes.join(' '))}`,
      codeVerifier,
      state,
    };
  }

  async authenticate(params: {
    code: string;
    codeVerifier: string;
    refresh?: string;
  }): Promise<AuthTokenDetails & { scope?: string }> {
    const [code, device_id] = params.code.split('&&&&');

    const formData = new FormData();
    formData.append('client_id', process.env.VK_ID!);
    formData.append('grant_type', 'authorization_code');
    formData.append('code_verifier', params.codeVerifier);
    formData.append('device_id', device_id);
    formData.append('code', code);
    formData.append('redirect_uri', this.redirectUri());

    const { access_token, scope, refresh_token, expires_in } = await (
      await this.fetch('https://id.vk.ru/oauth2/auth', {
        method: 'POST',
        body: formData,
      })
    ).json();

    const newFormData = new FormData();
    newFormData.append('client_id', process.env.VK_ID!);
    newFormData.append('access_token', access_token);

    const {
      user: { user_id, first_name, last_name, avatar },
    } = await (
      await this.fetch('https://id.vk.ru/oauth2/user_info', {
        method: 'POST',
        body: newFormData,
      })
    ).json();

    return {
      id: user_id,
      name: first_name + ' ' + last_name,
      accessToken: access_token,
      refreshToken: refresh_token + '&&&&' + device_id,
      expiresIn: dayjs().add(expires_in, 'seconds').unix() - dayjs().unix(),
      picture: avatar || '',
      username: first_name.toLowerCase(),
      scope: scope as string | undefined,
    };
  }

  // the token goes in the body, so it never reaches a URL or a log
  protected async api(
    method: string,
    accessToken: string,
    params: Record<string, string> = {}
  ): Promise<any> {
    const all = await (
      await this.fetch(
        `https://api.vk.ru/method/${method}`,
        {
          method: 'POST',
          body: new URLSearchParams({
            ...params,
            access_token: accessToken,
            v: VK_API_VERSION,
          }),
        },
        this.identifier
      )
    ).json();
    this.checkApiError(all);
    return all.response;
  }

  // VK answers HTTP 200 with { error } instead of { response } on failures,
  // so this.fetch never sees them and the post used to be marked completed.
  private checkApiError(all: any) {
    if (!all?.error) {
      return;
    }
    const { error_code, error_msg } = all.error;
    // request_params echoes what was sent, keep it out of the stored details
    const json = JSON.stringify({ error: { error_code, error_msg } });
    const message =
      VK_ERROR_MESSAGES[error_code] || error_msg || 'VK rejected the request';
    if (error_code === 5) {
      throw new RefreshToken(this.identifier, json, '{}', message);
    }
    if (VK_RETRY_ERRORS.includes(error_code)) {
      throw new Error(message);
    }
    throw new BadBody(this.identifier, json, '{}', message);
  }

  private async uploadFile(uploadUrl: string, field: string, path: string) {
    const fileName = path.split('/').at(-1)!;
    const formData = new FormDataNew();
    // the response of an axios read keeps its content-length, so form-data can
    // state the size of the upload instead of sending it chunked
    const { data: file } = await this.getSsrfSafeAxios().get(path, {
      responseType: 'stream',
    });
    formData.append(field, file, {
      filename: fileName,
      contentType: mime.lookup(fileName) || '',
    });

    const { data } = await this.getSsrfSafeAxios().post(uploadUrl, formData, {
      headers: formData.getHeaders(),
      // stream the file instead of buffering it for a redirect replay
      maxRedirects: 0,
    });
    return data;
  }

  private uploadFailed(value: any) {
    return new BadBody(
      this.identifier,
      JSON.stringify(value || {}),
      '{}',
      'VK did not accept the media file'
    );
  }

  private async uploadVideo(
    group: Record<string, string>,
    accessToken: string,
    path: string
  ) {
    const { upload_url, owner_id, video_id } = await this.api(
      'video.save',
      accessToken,
      group
    );
    const value = await this.uploadFile(upload_url, 'video_file', path);
    if (value?.error || value?.error_code) {
      throw this.uploadFailed(value);
    }
    return `video${owner_id}_${video_id}`;
  }

  private async uploadPhoto(
    group: Record<string, string>,
    accessToken: string,
    path: string
  ) {
    const { upload_url } = await this.api(
      'photos.getWallUploadServer',
      accessToken,
      group
    );
    const value = await this.uploadFile(upload_url, 'photo', path);
    if (!value?.photo || value.photo === '[]') {
      throw this.uploadFailed(value);
    }
    const [{ owner_id, id }] = await this.api(
      'photos.saveWallPhoto',
      accessToken,
      {
        ...group,
        photo: value.photo,
        server: String(value.server),
        hash: value.hash,
      }
    );
    return `photo${owner_id}_${id}`;
  }

  // returns the `attachments` value of wall.post / wall.createComment. One file
  // at a time: VK allows a user token only a few requests per second
  private async uploadMedia(
    ownerId: string,
    accessToken: string,
    post: PostDetails
  ): Promise<{ attachments?: string }> {
    const group: Record<string, string> = ownerId.startsWith('-')
      ? { group_id: ownerId.slice(1) }
      : {};
    const attachments: string[] = [];
    for (const media of post?.media || []) {
      attachments.push(
        hasExtension(media.path, 'mp4')
          ? await this.uploadVideo(group, accessToken, media.path)
          : await this.uploadPhoto(group, accessToken, media.path)
      );
    }
    return attachments.length ? { attachments: attachments.join(',') } : {};
  }

  async post(
    userId: string,
    accessToken: string,
    postDetails: PostDetails[]
  ): Promise<PostResponse[]> {
    const [firstPost] = postDetails;
    const ownerId = this.ownerId(userId);

    const { post_id } = await this.api('wall.post', accessToken, {
      owner_id: ownerId,
      // publish as the community, not as the admin who connected it
      ...(ownerId.startsWith('-') ? { from_group: '1' } : {}),
      message: firstPost.message,
      guid: firstPost.id,
      ...(await this.uploadMedia(ownerId, accessToken, firstPost)),
    });

    return [
      {
        id: firstPost.id,
        postId: String(post_id),
        releaseURL: `https://vk.com/feed?w=wall${ownerId}_${post_id}`,
        status: 'completed',
      },
    ];
  }

  async comment(
    userId: string,
    postId: string,
    lastCommentId: string | undefined,
    accessToken: string,
    postDetails: PostDetails[],
    integration: Integration
  ): Promise<PostResponse[]> {
    const [commentPost] = postDetails;
    const ownerId = this.ownerId(userId);

    const { comment_id } = await this.api('wall.createComment', accessToken, {
      owner_id: ownerId,
      post_id: postId,
      ...(ownerId.startsWith('-') ? { from_group: ownerId.slice(1) } : {}),
      message: commentPost.message,
      guid: commentPost.id,
      ...(await this.uploadMedia(ownerId, accessToken, commentPost)),
    });

    return [
      {
        id: commentPost.id,
        postId: String(comment_id),
        releaseURL: `https://vk.com/feed?w=wall${ownerId}_${postId}`,
        status: 'completed',
      },
    ];
  }

  async followers(
    id: string,
    accessToken: string
  ): Promise<number | undefined> {
    const [user] = await this.api('users.get', accessToken, {
      user_ids: id,
      fields: 'followers_count',
    });
    return followerCount(user?.followers_count);
  }

  async postAnalytics(
    integrationId: string,
    accessToken: string,
    postId: string,
    date: number
  ): Promise<AnalyticsData[]> {
    const today = dayjs().format('YYYY-MM-DD');

    try {
      // integrationId is the owner of the wall the post was published on
      const response = await this.api('wall.getById', accessToken, {
        posts: `${this.ownerId(integrationId)}_${postId}`,
      });

      const post = response?.items?.[0];

      if (!post) {
        return [];
      }

      const result: AnalyticsData[] = [];

      if (post.views?.count !== undefined) {
        result.push({
          label: 'Views',
          percentageChange: 0,
          data: [{ total: String(post.views.count), date: today }],
        });
      }

      if (post.likes?.count !== undefined) {
        result.push({
          label: 'Likes',
          percentageChange: 0,
          data: [{ total: String(post.likes.count), date: today }],
        });
      }

      if (post.reposts?.count !== undefined) {
        result.push({
          label: 'Reposts',
          percentageChange: 0,
          data: [{ total: String(post.reposts.count), date: today }],
        });
      }

      if (post.comments?.count !== undefined) {
        result.push({
          label: 'Comments',
          percentageChange: 0,
          data: [{ total: String(post.comments.count), date: today }],
        });
      }

      return result;
    } catch (err: any) {
      // Expired or revoked token, checkPostAnalytics refreshes it and retries once
      if (err instanceof RefreshToken) {
        throw err;
      }
      console.error(
        'Error fetching VK post analytics:',
        err?.cause?.code || err?.message || err
      );
      return [];
    }
  }
}
