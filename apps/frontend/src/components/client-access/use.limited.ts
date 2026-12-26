'use client';

import { useUser } from '@gitroom/frontend/components/layout/user.context';

// the member sees only the channels of the clients chosen for them
export const useLimited = () => !!useUser()?.limited;
