'use client';

import { usePathname } from 'next/navigation';
import { useMemo } from 'react';
import { useMenuItem } from '@gitroom/frontend/components/layout/top.menu';
import { useAdminMenu } from '@gitroom/frontend/components/admin/use.admin.menu';
import { useInboxChannels } from '@gitroom/frontend/components/inbox/use.inbox';

// how many comments wait for an answer, beside the title of the inbox
const InboxWaiting = () => {
  const { data } = useInboxChannels(60_000);
  const waiting = data?.reduce((all, c) => all + c.waiting, 0);
  return waiting ? (
    <span className="ms-[8px] min-w-[24px] h-[24px] px-[8px] rounded-full bg-forth text-white text-[13px] font-mono inline-flex items-center justify-center">
      {waiting}
    </span>
  ) : null;
};
export const Title = () => {
  const path = usePathname();
  const { all: menuItems } = useMenuItem();
  const adminMenu = useAdminMenu();
  const currentTitle = useMemo(() => {
    return [...menuItems, ...adminMenu.filter((item) => item.path)].find(
      (item) => path.indexOf(item.path) > -1
    )?.name;
  }, [path]);

  return (
    <div className="flex items-center min-w-0">
      <h1 className="truncate">{currentTitle}</h1>
      {path.startsWith('/inbox') && <InboxWaiting />}
    </div>
  );
};
