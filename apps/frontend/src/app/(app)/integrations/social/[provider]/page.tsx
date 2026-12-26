import { ContinueIntegration } from '@gitroom/frontend/components/launches/continue.integration';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { internalFetch } from '@gitroom/helpers/utils/internal.fetch';
import { russianReturnUrl } from '@gitroom/frontend/components/launches/callback.params';

export const dynamic = 'force-dynamic';

const siteOfState = async (state: string) =>
  (
    await (
      await internalFetch(
        `/integrations/public/site?state=${encodeURIComponent(state)}`
      )
    ).json()
  ).site;

export default async function Page(
  props: {
    params: Promise<{
      provider: string;
    }>;
    searchParams: Promise<any>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;

  const {
    provider
  } = params;

  const russianUrl = await russianReturnUrl(
    (await headers()).get('host'),
    provider,
    searchParams,
    siteOfState
  );
  if (russianUrl) {
    redirect(russianUrl);
  }

  const get = (await cookies()).get('auth');
  return <ContinueIntegration searchParams={searchParams} provider={provider} logged={!!get?.name} />;
}
