export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { ReviewAskLink } from '@gitroom/frontend/components/launches/review.ask.link';
import { BRAND_NAME } from '@gitroom/helpers/utils/brand';

export const metadata: Metadata = {
  title: `${BRAND_NAME} Review`,
  description: '',
};

export default async function Page(props: {
  params: Promise<{
    action: string;
  }>;
}) {
  const { action } = await props.params;
  return <ReviewAskLink action={action} />;
}
