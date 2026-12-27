import {
  isBillingEnabled,
  isPaymentAvailable,
} from '@gitroom/nestjs-libraries/services/billing/billing.enabled';
import { aiConfigured } from '@gitroom/helpers/utils/ai.mode';
import { SentryComponent } from '@gitroom/frontend/components/layout/sentry.component';

export const dynamic = 'force-dynamic';
import '../global.scss';
import 'react-tooltip/dist/react-tooltip.css';
import '@copilotkit/react-ui/styles.css';
import LayoutContext from '@gitroom/frontend/components/layout/layout.context';
import { ReactNode } from 'react';
import { fontVariables } from '@gitroom/frontend/fonts/brand/brand.fonts';
import PlausibleProvider from 'next-plausible';
import { VariableContextComponent } from '@gitroom/react/helpers/variable.context';
import { Fragment } from 'react';
import UtmSaver from '@gitroom/helpers/utils/utm.saver';
import { DubAnalytics } from '@gitroom/frontend/components/layout/dubAnalytics';
import { FacebookComponent } from '@gitroom/frontend/components/layout/facebook.component';
import { XPixelComponent } from '@gitroom/frontend/components/layout/x.pixel.component';
import { LinkedInPixelComponent } from '@gitroom/frontend/components/layout/linkedin.pixel.component';
import { GoogleTagManagerComponent } from '@gitroom/frontend/components/layout/gtm.component';
import { cookies, headers } from 'next/headers';
import { siteAddresses } from '@gitroom/helpers/subdomain/site';
import { anyAutomationsEnabled } from '@gitroom/helpers/utils/automations.enabled';
import {
  cookieName,
  fallbackLng,
} from '@gitroom/react/translation/i18n.config';
import { HtmlComponent } from '@gitroom/frontend/components/layout/html.component';
import Script from 'next/script';
import { RequestLanguage } from '@gitroom/frontend/components/layout/request.language';
import { ChangeDirClient } from '@gitroom/frontend/components/new-layout/change.dir.client';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const language = cookieStore.get(cookieName)?.value || fallbackLng;
  // Upstream reports to Postiz's Plausible site, report only to one of our own
  const Plausible = !!process.env.PLAUSIBLE_DOMAIN
    ? PlausibleProvider
    : Fragment;
  const addresses = siteAddresses((await headers()).get('host'));
  return (
    <html className={fontVariables}>
      <head>
        <link rel="icon" href="/favicon.ico" sizes="any" />
        {!!process.env.DATAFAST_WEBSITE_ID && (
          <Script
            data-website-id={process.env.DATAFAST_WEBSITE_ID}
            data-domain={new URL(process.env.FRONTEND_URL!).hostname}
            src="https://datafa.st/js/script.js"
            strategy="afterInteractive"
          />
        )}
      </head>
      <ChangeDirClient />
      <body
        className="light text-newTextColor !bg-primary font-sans"
      >
        <VariableContextComponent
          storageProvider={
            process.env.STORAGE_PROVIDER! as 'local' | 'cloudflare'
          }
          environment={process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV!}
          {...addresses}
          plontoKey={process.env.NEXT_PUBLIC_POLOTNO!}
          stripeClient={process.env.STRIPE_PUBLISHABLE_KEY!}
          isChatBase={!!process.env.CHATBASE_TOKEN}
          billingEnabled={isBillingEnabled()}
          xHidden={(process.env.HIDDEN_PROVIDERS || '')
            .split(',')
            .map((provider) => provider.trim())
            .includes('x')}
          paymentsAvailable={isPaymentAvailable()}
          discordUrl={process.env.NEXT_PUBLIC_DISCORD_SUPPORT!}
          isGeneral={!!process.env.IS_GENERAL}
          aiEnabled={aiConfigured()}
          genericOauth={!!process.env.POSTIZ_GENERIC_OAUTH}
          oauthLogoUrl={process.env.NEXT_PUBLIC_POSTIZ_OAUTH_LOGO_URL!}
          oauthDisplayName={process.env.NEXT_PUBLIC_POSTIZ_OAUTH_DISPLAY_NAME!}
          uploadDirectory={process.env.NEXT_PUBLIC_UPLOAD_STATIC_DIRECTORY!}
          cloudflareUrl={process.env.CLOUDFLARE_BUCKET_URL || ''}
          mainUrl={process.env.MAIN_URL || ''}
          dub={false}
          facebookPixel={process.env.NEXT_PUBLIC_FACEBOOK_PIXEL!}
          xPixel={process.env.NEXT_PUBLIC_X_PIXEL || ''}
          xPixelEvents={process.env.NEXT_PUBLIC_X_PIXEL_EVENTS || ''}
          linkedinPixel={process.env.NEXT_PUBLIC_LINKEDIN_PIXEL || ''}
          linkedinPixelEvents={
            process.env.NEXT_PUBLIC_LINKEDIN_PIXEL_EVENTS || ''
          }
          telegramBotName={process.env.TELEGRAM_BOT_NAME!}
          neynarClientId={process.env.NEYNAR_CLIENT_ID!}
          appleClientId={process.env.APPLE_CLIENT_ID!}
          isSecured={!process.env.NOT_SECURED}
          disableImageCompression={!!process.env.DISABLE_IMAGE_COMPRESSION}
          disableXAnalytics={!!process.env.DISABLE_X_ANALYTICS}
          sentryDsn={process.env.NEXT_PUBLIC_SENTRY_DSN!}
          extensionId={process.env.EXTENSION_ID || ''}
          googleAdsId={process.env.NEXT_PUBLIC_GTM_ID}
          googleAdsTrialTracking={process.env.NEXT_PUBLIC_TRACKING_TRIAL}
          language={language}
          recaptchaSiteKey={process.env.RECAPTCHA_SITE_KEY || ''}
          automations={anyAutomationsEnabled()}
          mediaProcessing={
            process.env.STORAGE_PROVIDER === 'cloudflare' &&
            !!process.env.RUNPOD_API_KEY &&
            !!process.env.RUNPOD_ENDPOINT_ID
          }
        >
          <RequestLanguage language={language}>
            <SentryComponent>
              <HtmlComponent />
              <DubAnalytics />
              <FacebookComponent />
              <XPixelComponent />
              <LinkedInPixelComponent />
              <GoogleTagManagerComponent gtmId={process.env.NEXT_PUBLIC_GTM_ID} />
              <Plausible
                domain={process.env.PLAUSIBLE_DOMAIN!}
              >
                <LayoutContext>
                  <UtmSaver />
                  {children}
                </LayoutContext>
              </Plausible>
            </SentryComponent>
          </RequestLanguage>
        </VariableContextComponent>
      </body>
    </html>
  );
}
