export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { Approvals } from '@gitroom/frontend/components/approvals/approvals';
import { BRAND_NAME } from '@gitroom/helpers/utils/brand';
export const metadata: Metadata = {
  title: `${BRAND_NAME} Approvals`,
  description: '',
};
export default async function Index() {
  return <Approvals />;
}
