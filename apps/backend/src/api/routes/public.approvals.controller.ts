import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ThrottlerRealIpGuard } from '@gitroom/nestjs-libraries/throttler/throttler.provider';
import { ApprovalReviewService } from '@gitroom/nestjs-libraries/database/prisma/approvals/approval.review.service';
import { ApprovalDecisionDto } from '@gitroom/nestjs-libraries/dtos/approvals/approvals.dto';

// The page of an approval link, without signing in: the token is the proof
@ApiTags('Public')
@Controller('/public/approvals')
@UseGuards(ThrottlerRealIpGuard)
@Throttle({ default: { limit: 300, ttl: 3600000 } })
export class PublicApprovalsController {
  constructor(private _reviewService: ApprovalReviewService) {}

  @Get('/:token')
  view(@Param('token') token: string) {
    return this._reviewService.view(token);
  }

  @Post('/:token/posts/:postId/decision')
  decide(
    @Param('token') token: string,
    @Param('postId') postId: string,
    @Body() body: ApprovalDecisionDto
  ) {
    return this._reviewService.decide(token, postId, body);
  }
}
