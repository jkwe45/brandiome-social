// A partner's link, <site>/r/<code>: remembers the code and opens the site
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getCookieUrlFromDomain } from '@gitroom/helpers/subdomain/subdomain.management';
import {
  isReferralCode,
  REFERRAL,
  REFERRAL_COOKIE,
  referralsMode,
} from '@gitroom/helpers/utils/referral';

const known = async (code: string) => {
  try {
    const response = await fetch(
      `${process.env.BACKEND_INTERNAL_URL}/public/referrals/${code}`,
      { cache: 'no-store', signal: AbortSignal.timeout(3000) }
    );
    return response.ok && (await response.json()).valid === true;
  } catch {
    return false;
  }
};

// undefined for every other request, and for all of them with the programme off
export const referralVisit = async (request: NextRequest) => {
  const match = /^\/r\/([^/]+)\/?$/.exec(request.nextUrl.pathname);
  if (!match || referralsMode() === 'off') {
    return undefined;
  }

  const response = NextResponse.redirect(
    new URL('/', request.nextUrl.href),
    302
  );
  response.headers.set('Cache-Control', 'no-store');

  const [, code] = match;
  // the first partner wins
  const first = isReferralCode(request.cookies.get(REFERRAL_COOKIE)?.value);
  if (!first && isReferralCode(code) && (await known(code))) {
    response.cookies.set(REFERRAL_COOKIE, code, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      maxAge: REFERRAL.cookieDays * 24 * 60 * 60,
      ...(!process.env.NOT_SECURED
        ? {
            secure: true,
            domain: getCookieUrlFromDomain(process.env.FRONTEND_URL!),
          }
        : {}),
    });
  }
  return response;
};
