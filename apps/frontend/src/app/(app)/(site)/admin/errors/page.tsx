export const dynamic = 'force-dynamic';
import { AdminErrorsComponent } from '@gitroom/frontend/components/admin/admin-errors.component';
import { Metadata } from 'next';
import { BRAND_NAME } from '@gitroom/helpers/utils/brand';

export const metadata: Metadata = {
  title: `${BRAND_NAME} Admin Errors`,
  description: '',
};

export default async function Page() {
  return (
    <div className="bg-newBgColorInner flex-1 min-w-0 flex-col flex p-[20px] mobile:p-[12px] gap-[12px]">
      <AdminErrorsComponent />
    </div>
  );
}
