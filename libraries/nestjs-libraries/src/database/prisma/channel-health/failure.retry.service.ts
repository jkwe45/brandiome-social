import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PostsService } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.service';
import { ChannelHealthRepository } from './channel.health.repository';
import { canRetry } from './failure.view';

const REFUSED = 'This post cannot be retried any more.';

@Injectable()
export class FailureRetryService {
  private _logger = new Logger(FailureRetryService.name);

  constructor(
    private _repository: ChannelHealthRepository,
    private _postsService: PostsService
  ) {}

  // The publish date and the content stay, so a client approval stays valid and
  // the approval gate runs as usual
  async retry(organizationId: string, failureId: string, userId: string) {
    const failure = await this._repository.findFailure(failureId);
    if (failure?.organizationId !== organizationId) {
      throw new NotFoundException();
    }

    const post = await this._repository.findPost(
      organizationId,
      failure.postId
    );
    const latest = (await this._repository.findLatestIds([failure.postId])).has(
      failure.id
    );
    if (
      !post ||
      !canRetry(failure, post, latest) ||
      !(await this._repository.requeuePost(
        organizationId,
        post.id,
        post.updatedAt
      ))
    ) {
      throw new ConflictException(REFUSED);
    }

    await this._repository.markRetried(failure.id, userId);

    // not awaited: a start can hang while Temporal is away. A post that did not
    // start stays queued, the hourly checks pick it up
    void this._postsService
      .startWorkflow(
        post.integration.providerIdentifier.split('-')[0].toLowerCase(),
        post.id,
        organizationId,
        'QUEUE'
      )
      .catch((err) => {
        this._logger.error(
          `Could not start the retry of ${post.id}: ${(err as Error)?.name}`
        );
      });

    return { ok: true };
  }
}
