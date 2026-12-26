export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { ChannelHealth } from '@gitroom/frontend/components/channel-health/channel.health';
import { BRAND_NAME } from '@gitroom/helpers/utils/brand';
export const metadata: Metadata = {
  title: `${BRAND_NAME} Channel health`,
  description: '',
};
export default async function Index() {
  return <ChannelHealth />;
}
