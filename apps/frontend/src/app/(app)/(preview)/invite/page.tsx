export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { cookies } from 'next/headers';
import { MantineWrapper } from '@gitroom/react/helpers/mantine.wrapper';
import { BRAND_NAME } from '@gitroom/helpers/utils/brand';
import { InviteComponent } from '@gitroom/frontend/components/invite/invite.component';

export const metadata: Metadata = {
  title: `${BRAND_NAME} Invitation`,
  description: '',
};

export default async function Page() {
  const logged = !!(await cookies()).get('auth')?.value;
  return (
    <MantineWrapper>
      <InviteComponent logged={logged} />
    </MantineWrapper>
  );
}
