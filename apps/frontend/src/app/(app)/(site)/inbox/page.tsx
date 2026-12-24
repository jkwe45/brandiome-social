export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { Inbox } from '@gitroom/frontend/components/inbox/inbox';
import { BRAND_NAME } from '@gitroom/helpers/utils/brand';
export const metadata: Metadata = {
  title: `${BRAND_NAME} Inbox`,
  description: '',
};
export default async function Index() {
  return <Inbox />;
}
