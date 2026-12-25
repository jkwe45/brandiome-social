import { followerCount } from '@gitroom/nestjs-libraries/integrations/social/follower.count';
import {
  AuthTokenDetails,
  PostDetails,
  PostResponse,
  SocialProvider,
} from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';
import { VkProvider } from '@gitroom/nestjs-libraries/integrations/social/vk.provider';
import { DashboardFunction } from '@gitroom/nestjs-libraries/integrations/dashboard.function.decorator';
import { BadBody } from '@gitroom/nestjs-libraries/integrations/social.abstract';
import { Integration } from '@prisma/client';

// Publishes on a community wall with the access token of its administrator.
// A community access token cannot do it: VK allows wall.post, the wall photo
// methods and video.save to user tokens only, so VK has to grant the app the
// wall, photos, video and groups rights (devsupport@corp.vk.com).
export class VkCommunityProvider extends VkProvider implements SocialProvider {
  override identifier = 'vk-community';
  override name = 'VK Community';
  override isBetweenSteps = true;
  pageRequiredToPost = true;
  override scopes = [
    'vkid.personal_info',
    'wall',
    'photos',
    'video',
    'groups',
  ];

  override async authenticate(params: {
    code: string;
    codeVerifier: string;
    refresh?: string;
  }) {
    const { scope, ...auth } = await super.authenticate(params);
    // without these two nothing can be published, say so while connecting
    this.checkScopes(['wall', 'groups'], scope || '');

    return {
      ...auth,
      // placeholder until a community is picked, so it never collides with the
      // personal VK channel of the same user
      id: `${this.identifier}_${auth.id}`,
    };
  }

  // communities are stored as VK addresses their walls: -groupId
  isPageId(internalId: string) {
    return /^-\d+$/.test(internalId);
  }

  override async followers(id: string, accessToken: string) {
    const response = await this.api('groups.getById', accessToken, {
      group_id: id.replace(/^-/, ''),
      fields: 'members_count',
    });
    // newer API versions wrap the list in `groups`
    return followerCount((response?.groups || response)?.[0]?.members_count);
  }

  @DashboardFunction()
  async pages(accessToken: string) {
    // `editor` returns the communities the user administers or edits
    const { items } = await this.api('groups.get', accessToken, {
      filter: 'editor',
      extended: '1',
      count: '1000',
    });

    return (items || []).map((group: any) => ({
      id: String(group.id),
      name: group.name as string,
      username: (group.screen_name || `club${group.id}`) as string,
      picture: (group.photo_200 || group.photo_100 || '') as string,
    }));
  }

  async fetchPageInformation(accessToken: string, params: { page: string }) {
    const groupId = String(params.page).replace(/^-/, '');
    // only a community the user can publish in is accepted
    const group = (await this.pages(accessToken)).find(
      (p: { id: string }) => p.id === groupId
    );

    return {
      id: group ? `-${group.id}` : '',
      name: group?.name || '',
      access_token: accessToken,
      picture: group?.picture || '',
      username: group?.username || '',
    };
  }

  async reConnect(
    id: string,
    requiredId: string,
    accessToken: string
  ): Promise<Omit<AuthTokenDetails, 'refreshToken' | 'expiresIn'>> {
    const information = await this.fetchPageInformation(accessToken, {
      page: requiredId,
    });
    if (!information.id) {
      throw new Error('You no longer manage this VK community');
    }

    return {
      id: information.id,
      name: information.name,
      accessToken: information.access_token,
      picture: information.picture,
      username: information.username,
    };
  }

  // a channel that never finished the community step still has the placeholder
  private checkCommunity(id: string) {
    if (!this.isPageId(id)) {
      throw new BadBody(
        this.identifier,
        '{}',
        '{}',
        'This channel is not linked to a VK community. Please finish connecting it and select a community.'
      );
    }
  }

  override async post(
    id: string,
    accessToken: string,
    postDetails: PostDetails[]
  ): Promise<PostResponse[]> {
    this.checkCommunity(id);
    return super.post(id, accessToken, postDetails);
  }

  override async comment(
    id: string,
    postId: string,
    lastCommentId: string | undefined,
    accessToken: string,
    postDetails: PostDetails[],
    integration: Integration
  ): Promise<PostResponse[]> {
    this.checkCommunity(id);
    return super.comment(
      id,
      postId,
      lastCommentId,
      accessToken,
      postDetails,
      integration
    );
  }
}
