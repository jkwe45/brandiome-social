import { Metadata } from 'next';
import { UPSTREAM_AI_OPEN } from '@gitroom/helpers/utils/ai.closed';
import { redirect } from 'next/navigation';
import { Agent } from '@gitroom/frontend/components/agents/agent';
import { BRAND_NAME } from '@gitroom/helpers/utils/brand';
export const metadata: Metadata = {
  title: `${BRAND_NAME} - Agent`,
  description: 'agents',
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!UPSTREAM_AI_OPEN) {
    return redirect('/launches');
  }
  return <Agent>{children}</Agent>;
}
