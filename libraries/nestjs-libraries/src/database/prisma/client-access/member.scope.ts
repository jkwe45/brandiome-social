// What a limited member works with. `undefined` means no limit, an empty list
// means nothing at all: never treat one as the other
export interface MemberScope {
  userId: string;
  customerIds: string[];
}

export interface ScopedMember {
  role?: string;
  limited?: boolean;
  clients?: { customerId: string }[];
}

// loaded together with the membership, so no request pays for a second lookup
export const memberAccessSelect = {
  limited: true,
  clients: {
    where: { customer: { deletedAt: null as Date | null } },
    select: { customerId: true },
  },
} as const;

// admins and owners cannot be limited
export const memberScope = (
  member: ScopedMember | undefined,
  userId: string
): MemberScope | undefined =>
  member?.limited && member.role === 'USER'
    ? {
        userId,
        customerIds: (member.clients ?? []).map((c) => c.customerId),
      }
    : undefined;

// Added to a channel filter. Under AND so it never replaces a filter of the
// caller, a channel without a client matches no list
export const channelsOf = (scope?: MemberScope) =>
  scope ? { AND: [{ customerId: { in: scope.customerIds } }] } : {};

// a token a user approved acts as that user, the organization's key does not
export const LIMITED_TOKEN_MESSAGE =
  'Your access is limited to certain clients, so apps cannot act on your behalf';
