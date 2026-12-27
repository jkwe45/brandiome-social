import {
  isBillingEnabled,
  isPaymentAvailable,
} from '@gitroom/nestjs-libraries/services/billing/billing.enabled';
import { aiConfigured } from '@gitroom/helpers/utils/ai.mode';
import { MantineWrapper } from '@gitroom/react/helpers/mantine.wrapper';

export const dynamic = 'force-dynamic';
import '../global.scss';
import 'react-tooltip/dist/react-tooltip.css';
import '@copilotkit/react-ui/styles.css';
import LayoutContext from '@gitroom/frontend/components/layout/layout.context';
import { ReactNode } from 'react';
import { fontVariables } from '@gitroom/frontend/fonts/brand/brand.fonts';
import { VariableContextComponent } from '@gitroom/react/helpers/variable.context';
import UtmSaver from '@gitroom/helpers/utils/utm.saver';
import { headers } from 'next/headers';
import { siteAddresses } from '@gitroom/helpers/subdomain/site';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const addresses = siteAddresses((await headers()).get('host'));
  return (
    <html className={fontVariables}>
      <head>
        <link rel="icon" href="/favicon.ico" sizes="any" />
      </head>
      <body
        className="light text-newTextColor !bg-primary font-sans"
      >
        <VariableContextComponent
          language="en"
          storageProvider={
            process.env.STORAGE_PROVIDER! as 'local' | 'cloudflare'
          }
          stripeClient=""
          environment={process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV!}
          {...addresses}
          plontoKey={process.env.NEXT_PUBLIC_POLOTNO!}
          billingEnabled={isBillingEnabled()}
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
          isChatBase={false}
          disableImageCompression={!!process.env.DISABLE_IMAGE_COMPRESSION}
          disableXAnalytics={!!process.env.DISABLE_X_ANALYTICS}
          sentryDsn={process.env.NEXT_PUBLIC_SENTRY_DSN!}
          extensionId={process.env.EXTENSION_ID || ''}
          mediaProcessing={
            process.env.STORAGE_PROVIDER === 'cloudflare' &&
            !!process.env.RUNPOD_API_KEY && !!process.env.RUNPOD_ENDPOINT_ID
          }
        >
          <MantineWrapper>
            <LayoutContext>
              <UtmSaver />
              {children}
            </LayoutContext>
          </MantineWrapper>
        </VariableContextComponent>
      </body>
    </html>
  );
}
