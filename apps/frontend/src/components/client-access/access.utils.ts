export interface Client {
  id: string;
  name: string;
}

export interface Access {
  limited: boolean;
  clientIds: string[];
}

export interface AccessMember {
  role: 'USER' | 'ADMIN' | 'SUPERADMIN';
  limited?: boolean;
  clients?: Client[];
}

export type AccessSummary =
  | { kind: 'full' }
  | { kind: 'all' }
  | { kind: 'none' }
  | { kind: 'clients'; names: string[] };

export const accessSummary = (member: AccessMember): AccessSummary => {
  if (member.role !== 'USER') {
    return { kind: 'full' };
  }
  if (!member.limited) {
    return { kind: 'all' };
  }
  const names = (member.clients || []).map((client) => client.name);
  return names.length ? { kind: 'clients', names } : { kind: 'none' };
};

export const initialAccess = (
  member?: Pick<AccessMember, 'limited' | 'clients'>
): Access => ({
  limited: !!member?.limited,
  clientIds: (member?.clients || []).map((client) => client.id),
});

export const toggleClient = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];

export const filterClients = (clients: Client[], query: string) => {
  const needle = query.trim().toLocaleLowerCase();
  return clients.filter((client) =>
    client.name.toLocaleLowerCase().includes(needle)
  );
};

// a client deleted while the dialog was open would be refused by the server.
// Without the list the choice is sent as it is
export const accessRequest = (access: Access, clients?: Client[]): Access => {
  if (!access.limited) {
    return { limited: false, clientIds: [] };
  }
  return {
    limited: true,
    clientIds: clients
      ? access.clientIds.filter((id) =>
          clients.some((client) => client.id === id)
        )
      : access.clientIds,
  };
};

export const seesNothing = (access: Access, clients?: Client[]) =>
  access.limited && !accessRequest(access, clients).clientIds.length;

export const inviteBody = <T extends { role: string }>(
  values: T,
  access: Access,
  clients?: Client[]
): T & Partial<Access> =>
  values.role === 'USER' && access.limited
    ? { ...values, ...accessRequest(access, clients) }
    : values;

// The server refuses these to a limited member, the app does not offer them
const DENIED_PAGES = ['/agents', '/automations', '/billing', '/third-party'];
const OPEN_SETTINGS_TABS = ['global_settings', 'plugs'];

export const isPageDenied = (path: string) =>
  DENIED_PAGES.some((page) => path === page || path.startsWith(`${page}/`));

export const isSettingsTabDenied = (tab: string) =>
  !OPEN_SETTINGS_TABS.includes(tab);
