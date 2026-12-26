import { getT } from '@gitroom/react/translation/get.translation.service.backend';

export const dynamic = 'force-dynamic';
import { ReactNode } from 'react';
import loadDynamic from 'next/dynamic';
import { BrandPanel } from '@gitroom/frontend/components/brand/brand.panel';
import { OtherSiteLogin } from '@gitroom/frontend/components/auth/other.site.login';
import { SITE_CHECKED_COOKIE } from '@gitroom/helpers/subdomain/site';
import { cookies } from 'next/headers';
import { SourceCodeNotice } from '@gitroom/frontend/components/brand/source.code.notice';
import { AttributionComponent } from '@gitroom/frontend/components/auth/attribution.component';
import { LogoTextComponent } from '@gitroom/frontend/components/ui/logo-text.component';
import { MantineWrapper } from '@gitroom/react/helpers/mantine.wrapper';
import { Toaster } from '@gitroom/react/toaster/toaster';
const ReturnUrlComponent = loadDynamic(() => import('./return.url.component'));
export default async function AuthLayout({
  children,
}: {
  children: ReactNode;
}) {
  const t = await getT();
  const siteChecked = (await cookies()).has(SITE_CHECKED_COOKIE);

  return (
    <MantineWrapper>
      <Toaster />
      <div className="bg-newBgColor flex flex-1 p-[12px] mobile:p-[8px] gap-[12px] mobile:gap-[8px] min-h-screen w-screen text-newTextColor">
        {/*<style>{`html, body {overflow-x: hidden;}`}</style>*/}
        <ReturnUrlComponent />
        <AttributionComponent />
        <div className="flex flex-col min-w-0 py-[40px] px-[20px] flex-1 lg:w-[600px] lg:flex-none rounded-[16px] p-[12px] bg-newBgColorInner border border-newBorder">
          <div className="w-full max-w-[440px] mx-auto justify-center gap-[20px] h-full flex flex-col">
            <LogoTextComponent />
            <OtherSiteLogin checked={siteChecked}>
              <div className="flex">{children}</div>
            </OtherSiteLogin>
            <SourceCodeNotice />
          </div>
        </div>
        <BrandPanel />
      </div>
    </MantineWrapper>
  );
}
