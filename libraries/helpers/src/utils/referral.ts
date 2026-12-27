// The rules of our referral programme, shared by the backend and the web server

export const REFERRAL = {
  // of every paid order of the invited organization
  percent: 20,
  // counted from its registration
  months: 12,
  // a reward can be spent this many days after the payment
  holdDays: 14,
  cookieDays: 60,
  // how much of a plan one exchange can buy
  maxRedeemMonths: 12,
  codeLength: 8,
  // without 0 o 1 i l, which are read one for another
  alphabet: 'abcdefghjkmnpqrstuvwxyz23456789',
} as const;

// holds the code and nothing else
export const REFERRAL_COOKIE = 'referral';

export const isReferralCode = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length === REFERRAL.codeLength &&
  [...value].every((char) => REFERRAL.alphabet.includes(char));

export type ReferralsMode = 'off' | 'admin' | 'on';

// REFERRALS_MODE: off unless it says otherwise
export const referralsMode = (): ReferralsMode => {
  const mode = process.env.REFERRALS_MODE;
  return mode === 'admin' || mode === 'on' ? mode : 'off';
};

// who may see the programme of an organization: its owner and admins
export const referralsVisible = (
  user: { isSuperAdmin?: boolean },
  role: string | undefined,
  limited = false
) => {
  const mode = referralsMode();
  return (
    mode !== 'off' &&
    !limited &&
    (role === 'ADMIN' || role === 'SUPERADMIN') &&
    (mode === 'on' || !!user.isSuperAdmin)
  );
};
