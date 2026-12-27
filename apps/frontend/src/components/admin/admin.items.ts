// The admin section of the left menu: pages have a path, the rest open a modal.
// Hiding it is not access control, the server checks every request
export const ADMIN_ITEMS = [
  { key: 'access', path: '/admin/access' },
  { key: 'referrals', path: '/admin/referrals' },
  { key: 'users', path: '' },
  { key: 'announcement', path: '' },
  { key: 'errors', path: '/admin/errors' },
  { key: 'stats', path: '/admin/stats' },
  { key: 'import', path: '' },
] as const;

export type AdminItemKey = (typeof ADMIN_ITEMS)[number]['key'];

export const adminItems = (
  user?: { admin?: boolean; referralsAdmin?: boolean } | null
) =>
  user?.admin
    ? // the partners page is shown while the programme is switched on
      ADMIN_ITEMS.filter(
        (item) => item.key !== 'referrals' || user.referralsAdmin
      )
    : [];
