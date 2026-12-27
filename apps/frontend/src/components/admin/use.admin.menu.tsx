'use client';

import { ReactNode, useCallback } from 'react';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { AddAnnouncementModal } from '@gitroom/frontend/components/layout/impersonate';
import { ImportDebugPostModal } from '@gitroom/frontend/components/launches/import-debug-post.modal';
import { AdminItemKey, adminItems } from './admin.items';
import { FindUserModal } from './find.user.modal';

const icon = (path: string) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
    <path
      d={path}
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const ICONS: Record<AdminItemKey, ReactNode> = {
  access: icon('M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2'),
  referrals: icon('M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M2 20a6 6 0 0 1 12 0M18 8v6M15 11h6'),
  users: icon('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0'),
  announcement: icon('M4 10v4h3l8 5V5l-8 5zM19 9a4 4 0 0 1 0 6'),
  errors: icon('M12 4 2 20h20zM12 10v4M12 17.5v.01'),
  stats: icon('M4 20V10M10 20V4M16 20v-7M2 20h20'),
  import: icon('M12 3v12M7 10l5 5 5-5M4 21h16'),
};

export const useAdminMenu = () => {
  const user = useUser();
  const t = useT();
  const { openModal } = useModals();

  const labels: Record<AdminItemKey, string> = {
    access: t('view_access', 'Access & Limits'),
    referrals: t('referral_partners', 'Partners'),
    users: t('admin_users', 'Users'),
    announcement: t('admin_announcement', 'Announcement'),
    errors: t('admin_errors', 'Errors'),
    stats: t('admin_statistics', 'Statistics'),
    import: t('import_debug_post', 'Import Debug Post'),
  };

  const open = useCallback(
    (key: AdminItemKey) => () => {
      if (key === 'users') {
        openModal({
          title: t('admin_view_as', 'View the app as a user'),
          children: () => <FindUserModal />,
        });
      }
      if (key === 'announcement') {
        openModal({
          title: t('add_announcement', 'Add Announcement'),
          children: (close) => <AddAnnouncementModal close={close} />,
        });
      }
      if (key === 'import') {
        openModal({
          title: t('import_debug_post', 'Import Debug Post'),
          maxSize: 800,
          children: (close) => <ImportDebugPostModal close={close} />,
        });
      }
    },
    [t]
  );

  return adminItems(user).map(({ key, path }) => ({
    name: labels[key],
    icon: ICONS[key],
    path,
    onClick: path ? undefined : open(key),
  }));
};
