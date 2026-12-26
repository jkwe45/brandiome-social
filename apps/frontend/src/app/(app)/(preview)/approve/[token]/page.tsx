export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { GuestApproval } from '@gitroom/frontend/components/approvals/guest.approval';
import { LogoTextComponent } from '@gitroom/frontend/components/ui/logo-text.component';
import { BRAND_NAME } from '@gitroom/helpers/utils/brand';
export const metadata: Metadata = {
  title: `${BRAND_NAME} Approval`,
  description: '',
  robots: { index: false, follow: false },
  // the address is the key to the page: no other site gets it
  referrer: 'no-referrer',
};
export default async function Index(props: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await props.params;
  return (
    <main className="mx-auto w-full max-w-[640px] p-[12px] flex flex-col gap-[12px] text-newTextColor">
      <div className="text-textColor">
        <LogoTextComponent />
      </div>
      <GuestApproval token={token} />
    </main>
  );
}
