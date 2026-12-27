import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getCookieUrlFromDomain } from '@gitroom/helpers/subdomain/subdomain.management';
import { internalFetch } from '@gitroom/helpers/utils/internal.fetch';
import {
  appHome,
  isMainHost,
  isRussianHost,
  isRussianLoginState,
  otherSite,
  russianOrigin,
  SITE_CHECKED_COOKIE,
  toRussianSite,
} from '@gitroom/helpers/subdomain/site';
import { referralVisit } from './referral.visit';
import acceptLanguage from 'accept-language';
import {
  cookieName,
  headerName,
  languages,
} from '@gitroom/react/translation/i18n.config';
acceptLanguage.languages(languages);

// This function can be marked `async` if using `await` inside
export async function proxy(request: NextRequest) {
  const nextUrl = request.nextUrl;
  const host = request.headers.get('host');
  const referral = await referralVisit(request);
  if (referral) {
    return referral;
  }
  // a sign-in started on the Russian address: its cookies are there
  if (
    russianOrigin() &&
    isMainHost(host) &&
    isRussianLoginState(nextUrl.searchParams.get('state'))
  ) {
    return NextResponse.redirect(
      toRussianSite(nextUrl.pathname, nextUrl.search)
    );
  }
  // the mobile app's ?loggedAuth= only signs in its /provider/ pages, which
  // are let through below
  const authCookie = request.cookies.get('auth') || request.headers.get('auth');
  const approval = nextUrl.pathname.startsWith('/approve/');
  // the Russian address is in Russian until the person chooses a language
  const russianDefault =
    !approval && isRussianHost(host) && !request.cookies.has(cookieName);
  const lng = request.cookies.has(cookieName)
    ? acceptLanguage.get(request.cookies.get(cookieName).value)
    : russianDefault
    ? 'ru'
    : acceptLanguage.get(
        request.headers.get('Accept-Language') ||
          request.headers.get('accept-language')
      );

  // the approval page of a client, who has no account and no language cookie:
  // the server renders it in the language of the browser
  const guestLanguage =
    russianDefault ||
    (approval && !request.cookies.has(cookieName) && !!lng);
  if (guestLanguage) {
    request.cookies.set(cookieName, lng);
  }

  const requestHeaders = new Headers(request.headers);
  if (lng) {
    requestHeaders.set(headerName, lng);
  }

  const topResponse = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  if (lng) {
    topResponse.headers.set(cookieName, lng);
  }
  if (guestLanguage) {
    topResponse.cookies.set(cookieName, lng, { path: '/' });
  }

  if (nextUrl.pathname.startsWith('/modal/') && !authCookie) {
    return NextResponse.redirect(new URL(`/auth/login-required`, nextUrl.href));
  }

  if (
    nextUrl.pathname.startsWith('/uploads/') ||
    nextUrl.pathname.startsWith('/p/') ||
    nextUrl.pathname.startsWith('/approve/') ||
    nextUrl.pathname.startsWith('/provider/') ||
    nextUrl.pathname.startsWith('/icons/') ||
    // the links of the review ask email, signed in or not
    nextUrl.pathname.startsWith('/review-ask/') ||
    // the page of a deletion link handles signed-out visitors itself
    nextUrl.pathname.startsWith('/delete-account/') ||
    // the consent screen of MCP / OAuth clients handles signed-out visitors
    // itself (sign in and come back, or connect a self-hosted instance)
    nextUrl.pathname.startsWith('/oauth/authorize')
  ) {
    return topResponse;
  }

  if (
    nextUrl.pathname.startsWith('/integrations/social/') &&
    nextUrl.href.indexOf('state=login') === -1
  ) {
    return topResponse;
  }

  // an invitation link: open to people with and without an account
  if (nextUrl.pathname === '/invite') {
    return topResponse;
  }
  const invited = request.cookies.has('accessinvite');

  // the page of a connect link (public API), opened by people with no account
  if (nextUrl.pathname.startsWith('/integrations/connect/')) {
    return topResponse;
  }

  // If the URL is logout, delete the cookie and redirect to login
  if (nextUrl.href.indexOf('/auth/logout') > -1) {
    // the other address signed out and sends the visitor through this one
    const other =
      nextUrl.searchParams.get('from') === 'site' ? otherSite(host) : undefined;
    const response = NextResponse.redirect(
      other ? `${other}/` : new URL('/auth/login', nextUrl.href)
    );
    const options = {
      path: '/',
      ...(!process.env.NOT_SECURED
        ? {
            secure: true,
            httpOnly: true,
            sameSite: false as const,
          }
        : {}),
      domain: getCookieUrlFromDomain(process.env.FRONTEND_URL!),
    };
    for (const name of other ? ['auth', 'showorg', 'impersonate'] : ['auth']) {
      response.cookies.set(name, '', { ...options, maxAge: -1 });
    }
    if (!other && otherSite(host)) {
      // or the login page would sign the person in again from there
      response.cookies.set(SITE_CHECKED_COOKIE, '1', { ...options, maxAge: 60 });
    }
    return response;
  }

  if (
    nextUrl.pathname.startsWith('/auth/register') &&
    process.env.DISABLE_REGISTRATION === 'true' &&
    !invited
  ) {
    return NextResponse.redirect(new URL('/auth/login', nextUrl.href));
  }

  const org = nextUrl.searchParams.get('org');
  const url = new URL(nextUrl).search;
  if (!nextUrl.pathname.startsWith('/auth') && !authCookie) {
    // with registration closed the sign-up page only sends people to sign in
    if (
      process.env.DISABLE_REGISTRATION === 'true' &&
      !invited &&
      !org &&
      !nextUrl.searchParams.has('code')
    ) {
      return NextResponse.redirect(new URL(`/auth/login${url}`, nextUrl.href));
    }
    const providers = ['google', 'settings'];
    const findIndex = providers.find((p) => nextUrl.href.indexOf(p) > -1);
    const additional = !findIndex
      ? ''
      : (url.indexOf('?') > -1 ? '&' : '?') +
        `provider=${(findIndex === 'settings'
          ? process.env.POSTIZ_GENERIC_OAUTH
            ? 'generic'
            : 'github'
          : findIndex
        ).toUpperCase()}`;
    return NextResponse.redirect(
      new URL(`/auth${url}${additional}`, nextUrl.href)
    );
  }

  const home = appHome(!!process.env.IS_GENERAL);

  // signed in already: to the app, not through "/" (the public site there)
  if (nextUrl.pathname.startsWith('/auth') && authCookie) {
    // signed in through an invitation link: back to it, to accept
    return NextResponse.redirect(
      new URL(
        invited ? '/invite' : org ? `${home}${url}` : home,
        nextUrl.href
      )
    );
  }
  if (nextUrl.pathname.startsWith('/auth') && !authCookie) {
    if (org) {
      const redirect = NextResponse.redirect(new URL(`/auth`, nextUrl.href));
      redirect.cookies.set('org', org, {
        ...(!process.env.NOT_SECURED
          ? {
              path: '/',
              secure: true,
              httpOnly: true,
              sameSite: false,
              domain: getCookieUrlFromDomain(process.env.FRONTEND_URL!),
            }
          : {}),
        expires: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
      });
      return redirect;
    }
    return topResponse;
  }
  try {
    if (org) {
      const { id } = await (
        await internalFetch('/user/join-org', {
          body: JSON.stringify({
            org,
          }),
          method: 'POST',
          // joining doesn't depend on the selected org, and a stale one
          // would be refused
          headers: { showorg: '' },
        })
      ).json();
      const redirect = NextResponse.redirect(new URL(home, nextUrl.href));
      if (id) {
        redirect.cookies.set('showorg', id, {
          ...(!process.env.NOT_SECURED
            ? {
                path: '/',
                secure: true,
                httpOnly: true,
                sameSite: false,
                domain: getCookieUrlFromDomain(process.env.FRONTEND_URL!),
              }
            : {}),
          expires: new Date(Date.now() + 1000 * 60 * 60 * 24 * 365),
        });
      }
      return redirect;
    }
    if (nextUrl.pathname === '/') {
      return NextResponse.redirect(new URL(home, nextUrl.href));
    }

    return topResponse;
  } catch (err) {
    console.log('err', err);
    return NextResponse.redirect(new URL('/auth/logout', nextUrl.href));
  }
}

// See "Matching Paths" below to learn more
export const config = {
  matcher: '/((?!api/|_next/|_static/|_vercel|[\\w-]+\\.\\w+).*)',
};