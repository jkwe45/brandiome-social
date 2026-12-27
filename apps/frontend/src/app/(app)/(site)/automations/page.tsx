export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { Automations } from '@gitroom/frontend/components/automations/automations';
import { anyAutomationsEnabled } from '@gitroom/helpers/utils/automations.enabled';
import { redirect } from 'next/navigation';
import { BRAND_NAME } from '@gitroom/helpers/utils/brand';
export const metadata: Metadata = {
  title: `${BRAND_NAME} Automations`,
  description: '',
};
export default async function Index() {
  // hidden from the menu while no source of comments is on
  // answered
  if (!anyAutomationsEnabled()) {
    return redirect('/launches');
  }
  return <Automations />;
}
