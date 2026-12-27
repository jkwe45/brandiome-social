import { Global, Module } from '@nestjs/common';
import { PrismaRepository, PrismaService, PrismaTransaction } from './prisma.service';
import { OrganizationRepository } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.repository';
import { OrganizationService } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.service';
import { UsersService } from '@gitroom/nestjs-libraries/database/prisma/users/users.service';
import { UsersRepository } from '@gitroom/nestjs-libraries/database/prisma/users/users.repository';
import { SubscriptionService } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/subscription.service';
import { SubscriptionRepository } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/subscription.repository';
import { NotificationService } from '@gitroom/nestjs-libraries/database/prisma/notifications/notification.service';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { IntegrationRepository } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.repository';
import { PostsService } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.service';
import { PostsRepository } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.repository';
import { IntegrationManager } from '@gitroom/nestjs-libraries/integrations/integration.manager';
import { MediaService } from '@gitroom/nestjs-libraries/database/prisma/media/media.service';
import { MediaRepository } from '@gitroom/nestjs-libraries/database/prisma/media/media.repository';
import { NotificationsRepository } from '@gitroom/nestjs-libraries/database/prisma/notifications/notifications.repository';
import { EmailService } from '@gitroom/nestjs-libraries/services/email.service';
import { EncryptionService } from '@gitroom/nestjs-libraries/services/encryption.service';
import { StripeService } from '@gitroom/nestjs-libraries/services/stripe.service';
import { PaymentService } from '@gitroom/nestjs-libraries/services/payment/payment.service';
import { PaymentProviderManager } from '@gitroom/nestjs-libraries/services/payment/payment.provider.manager';
import { RevenueCatProvider } from '@gitroom/nestjs-libraries/services/payment/providers/revenuecat.provider';
import { AttributionService } from '@gitroom/nestjs-libraries/services/attribution/attribution.service';
import { AttributionProviderManager } from '@gitroom/nestjs-libraries/services/attribution/attribution.provider.manager';
import { LeadJourneyProvider } from '@gitroom/nestjs-libraries/services/attribution/providers/leadjourney.provider';
import { ExtractContentService } from '@gitroom/nestjs-libraries/openai/extract.content.service';
import { OpenaiService } from '@gitroom/nestjs-libraries/openai/openai.service';
import { DeepgramService } from '@gitroom/nestjs-libraries/deepgram/deepgram.service';
import { ClippingService } from '@gitroom/nestjs-libraries/database/prisma/clipping/clipping.service';
import { ClippingRepository } from '@gitroom/nestjs-libraries/database/prisma/clipping/clipping.repository';
import { AutomationService } from '@gitroom/nestjs-libraries/database/prisma/automations/automation.service';
import { AutomationRepository } from '@gitroom/nestjs-libraries/database/prisma/automations/automation.repository';
import { AgenciesService } from '@gitroom/nestjs-libraries/database/prisma/agencies/agencies.service';
import { AgenciesRepository } from '@gitroom/nestjs-libraries/database/prisma/agencies/agencies.repository';
import { TrackService } from '@gitroom/nestjs-libraries/track/track.service';
import { PixelProviderManager } from '@gitroom/nestjs-libraries/track/pixel.provider.manager';
import { FacebookPixelProvider } from '@gitroom/nestjs-libraries/track/providers/facebook.pixel.provider';
import { XPixelProvider } from '@gitroom/nestjs-libraries/track/providers/x.pixel.provider';
import { LinkedInPixelProvider } from '@gitroom/nestjs-libraries/track/providers/linkedin.pixel.provider';
import { ShortLinkService } from '@gitroom/nestjs-libraries/short-linking/short.link.service';
import { WebhooksRepository } from '@gitroom/nestjs-libraries/database/prisma/webhooks/webhooks.repository';
import { WebhooksService } from '@gitroom/nestjs-libraries/database/prisma/webhooks/webhooks.service';
import { SignatureRepository } from '@gitroom/nestjs-libraries/database/prisma/signatures/signature.repository';
import { SignatureService } from '@gitroom/nestjs-libraries/database/prisma/signatures/signature.service';
import { AutopostRepository } from '@gitroom/nestjs-libraries/database/prisma/autopost/autopost.repository';
import { AutopostService } from '@gitroom/nestjs-libraries/database/prisma/autopost/autopost.service';
import { SetsService } from '@gitroom/nestjs-libraries/database/prisma/sets/sets.service';
import { SetsRepository } from '@gitroom/nestjs-libraries/database/prisma/sets/sets.repository';
import { ThirdPartyRepository } from '@gitroom/nestjs-libraries/database/prisma/third-party/third-party.repository';
import { ThirdPartyService } from '@gitroom/nestjs-libraries/database/prisma/third-party/third-party.service';
import { VideoManager } from '@gitroom/nestjs-libraries/videos/video.manager';
import { FalService } from '@gitroom/nestjs-libraries/openai/fal.service';
import { RefreshIntegrationService } from '@gitroom/nestjs-libraries/integrations/refresh.integration.service';
import { OAuthRepository } from '@gitroom/nestjs-libraries/database/prisma/oauth/oauth.repository';
import { OAuthService } from '@gitroom/nestjs-libraries/database/prisma/oauth/oauth.service';
import { AnnouncementsRepository } from '@gitroom/nestjs-libraries/database/prisma/announcements/announcements.repository';
import { AnnouncementsService } from '@gitroom/nestjs-libraries/database/prisma/announcements/announcements.service';
import { ErrorsRepository } from '@gitroom/nestjs-libraries/database/prisma/errors/errors.repository';
import { ErrorsService } from '@gitroom/nestjs-libraries/database/prisma/errors/errors.service';
import { AdminStatsRepository } from '@gitroom/nestjs-libraries/database/prisma/admin-stats/admin-stats.repository';
import { AdminStatsService } from '@gitroom/nestjs-libraries/database/prisma/admin-stats/admin-stats.service';

import { InboxService } from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.service';
import { PolledAutomationRepository } from '@gitroom/nestjs-libraries/database/prisma/automations/polled.automation.repository';
import { PolledReplyService } from '@gitroom/nestjs-libraries/database/prisma/automations/polled.reply.service';
import { PolledAutomationService } from '@gitroom/nestjs-libraries/database/prisma/automations/polled.automation.service';
import { InboxRepository } from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.repository';
import { AccessRepository } from '@gitroom/nestjs-libraries/database/prisma/access/access.repository';
import { LimitsService } from '@gitroom/nestjs-libraries/database/prisma/access/limits.service';
import { AccessService } from '@gitroom/nestjs-libraries/database/prisma/access/access.service';
import { MetaCallbacksService } from '@gitroom/nestjs-libraries/database/prisma/meta-callbacks/meta.callbacks.service';
import { AnalyticsRepository } from '@gitroom/nestjs-libraries/database/prisma/analytics/analytics.repository';
import { AnalyticsService } from '@gitroom/nestjs-libraries/database/prisma/analytics/analytics.service';

import { PaymentOrderRepository } from '@gitroom/nestjs-libraries/database/prisma/payment-orders/payment.order.repository';
import { PaymentOrderService } from '@gitroom/nestjs-libraries/database/prisma/payment-orders/payment.order.service';
import { PaymentSettlementService } from '@gitroom/nestjs-libraries/database/prisma/payment-orders/payment.settlement.service';
import { PaymentReminderService } from '@gitroom/nestjs-libraries/database/prisma/payment-orders/payment.reminder.service';
import { ProdamusProvider } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.provider';
import { ApprovalsRepository } from '@gitroom/nestjs-libraries/database/prisma/approvals/approvals.repository';
import { ApprovalsService } from '@gitroom/nestjs-libraries/database/prisma/approvals/approvals.service';
import { ApprovalStatusService } from '@gitroom/nestjs-libraries/database/prisma/approvals/approval.status.service';
import { ApprovalReviewService } from '@gitroom/nestjs-libraries/database/prisma/approvals/approval.review.service';
import { ApprovalGateService } from '@gitroom/nestjs-libraries/database/prisma/approvals/approval.gate.service';
import { AlertsRepository } from '@gitroom/nestjs-libraries/database/prisma/channel-health/alerts.repository';
import { ChannelHealthRepository } from '@gitroom/nestjs-libraries/database/prisma/channel-health/channel.health.repository';
import { AlertDeliveryService } from '@gitroom/nestjs-libraries/database/prisma/channel-health/alert.delivery.service';
import { FailureReportService } from '@gitroom/nestjs-libraries/database/prisma/channel-health/failure.report.service';
import { FailureRetryService } from '@gitroom/nestjs-libraries/database/prisma/channel-health/failure.retry.service';
import { ChannelHealthService } from '@gitroom/nestjs-libraries/database/prisma/channel-health/channel.health.service';
import { ChannelWarningService } from '@gitroom/nestjs-libraries/database/prisma/channel-health/channel.warning.service';
import { TelegramLinkService } from '@gitroom/nestjs-libraries/database/prisma/channel-health/telegram.link.service';
import { TelegramUpdatesService } from '@gitroom/nestjs-libraries/database/prisma/channel-health/telegram.updates.service';
import { TelegramAlertsClient } from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.client';
import { TelegramAlertsWebhook } from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.webhook';

import { ClientAccessRepository } from '@gitroom/nestjs-libraries/database/prisma/client-access/client.access.repository';
import { ClientAccessService } from '@gitroom/nestjs-libraries/database/prisma/client-access/client.access.service';

import { BrandingRepository } from '@gitroom/nestjs-libraries/database/prisma/reports/branding.repository';
import { BrandingService } from '@gitroom/nestjs-libraries/database/prisma/reports/branding.service';
import { ReportsService } from '@gitroom/nestjs-libraries/database/prisma/reports/reports.service';

import { ReferralRepository } from '@gitroom/nestjs-libraries/database/prisma/referrals/referral.repository';
import { ReferralRewardService } from '@gitroom/nestjs-libraries/database/prisma/referrals/referral.reward.service';
import { ReferralService } from '@gitroom/nestjs-libraries/database/prisma/referrals/referral.service';
import { AiUsageRepository } from '@gitroom/nestjs-libraries/database/prisma/ai-usage/ai.usage.repository';
import { AiUsageService } from '@gitroom/nestjs-libraries/database/prisma/ai-usage/ai.usage.service';
import { OpenRouterClient } from '@gitroom/nestjs-libraries/ai/openrouter.client';
import { AiService } from '@gitroom/nestjs-libraries/ai/ai.service';
import { AiStatusService } from '@gitroom/nestjs-libraries/ai/ai.status.service';

@Global()
@Module({
  imports: [],
  controllers: [],
  providers: [
    PrismaService,
    PrismaRepository,
    PrismaTransaction,
    AnalyticsService,
    AnalyticsRepository,
    UsersService,
    UsersRepository,
    OrganizationService,
    OrganizationRepository,
    SubscriptionService,
    SubscriptionRepository,
    NotificationService,
    NotificationsRepository,
    WebhooksRepository,
    WebhooksService,
    IntegrationService,
    IntegrationRepository,
    PostsService,
    PostsRepository,
    StripeService,
    PaymentService,
    PaymentProviderManager,
    RevenueCatProvider,
    AttributionService,
    AttributionProviderManager,
    LeadJourneyProvider,
    SignatureRepository,
    AutopostRepository,
    AutopostService,
    SignatureService,
    MediaService,
    MediaRepository,
    AgenciesService,
    AgenciesRepository,
    IntegrationManager,
    RefreshIntegrationService,
    ExtractContentService,
    OpenaiService,
    DeepgramService,
    ClippingService,
    ClippingRepository,
    AutomationService,
    AutomationRepository,
    FalService,
    EmailService,
    EncryptionService,
    TrackService,
    PixelProviderManager,
    FacebookPixelProvider,
    XPixelProvider,
    LinkedInPixelProvider,
    ShortLinkService,
    SetsService,
    SetsRepository,
    ThirdPartyRepository,
    ThirdPartyService,
    OAuthRepository,
    OAuthService,
    VideoManager,
    AnnouncementsRepository,
    AnnouncementsService,
    ErrorsRepository,
    ErrorsService,
    AdminStatsRepository,
    AdminStatsService,
    InboxRepository,
    InboxService,
    PolledAutomationRepository,
    PolledReplyService,
    PolledAutomationService,
    AccessRepository,
    LimitsService,
    AccessService,
    MetaCallbacksService,
    PaymentOrderRepository,
    PaymentOrderService,
    PaymentSettlementService,
    PaymentReminderService,
    ProdamusProvider,
    ApprovalsRepository,
    ApprovalsService,
    ApprovalStatusService,
    ApprovalReviewService,
    ApprovalGateService,
    AlertsRepository,
    ChannelHealthRepository,
    AlertDeliveryService,
    FailureReportService,
    FailureRetryService,
    ChannelHealthService,
    ChannelWarningService,
    TelegramLinkService,
    TelegramUpdatesService,
    TelegramAlertsClient,
    TelegramAlertsWebhook,
    ClientAccessRepository,
    ClientAccessService,
    AiUsageRepository,
    AiUsageService,
    OpenRouterClient,
    AiService,
    AiStatusService,
    BrandingRepository,
    BrandingService,
    ReportsService,
    ReferralRepository,
    ReferralRewardService,
    ReferralService,
  ],
  get exports() {
    return this.providers;
  },
})
export class DatabaseModule {}
