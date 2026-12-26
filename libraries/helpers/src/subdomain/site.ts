// The app's main address is FRONTEND_URL: the networks, e-mails and webhooks
// use it. RU_FRONTEND_URL is an optional second address of the same app. An
// origin always comes from these two, never from the Host of a request

const parse = (url?: string) => {
  try {
    return new URL(url!);
  } catch {
    return null;
  }
};

const russianSite = () => {
  const russian = parse(process.env.RU_FRONTEND_URL);
  return russian && russian.host !== parse(process.env.FRONTEND_URL)?.host
    ? russian
    : null;
};

export const russianOrigin = () => russianSite()?.origin;

export const isRussianHost = (host?: string | null) =>
  !!host && russianSite()?.host === host.toLowerCase();

export const isMainHost = (host?: string | null) =>
  !!host && parse(process.env.FRONTEND_URL)?.host === host.toLowerCase();

export const siteOrigin = (host?: string | null) =>
  isRussianHost(host) ? russianOrigin()! : process.env.FRONTEND_URL!;

// the address of the app the visitor is not on, undefined with only one
export const otherSite = (host?: string | null) =>
  isRussianHost(host)
    ? parse(process.env.FRONTEND_URL)?.origin
    : isMainHost(host)
    ? russianOrigin()
    : undefined;

// The other address was asked for a session a moment ago
export const SITE_CHECKED_COOKIE = 'site_checked';

// A path of the app to come back to, null for anything that leads elsewhere
export const localPath = (host?: string | null, to?: unknown) => {
  if (typeof to !== 'string' || !to.startsWith('/') || to.length > 1000) {
    return null;
  }
  const { backendUrl, frontEndUrl } = siteAddresses(host);
  const url = parse(to.replace(/^\/*/, `${parse(frontEndUrl)?.origin}/`));
  const api = parse(backendUrl)?.pathname.replace(/\/+$/, '');
  return !url ||
    url.origin !== parse(frontEndUrl)?.origin ||
    url.pathname.startsWith('//') ||
    (api && url.pathname.startsWith(`${api}/`))
    ? null
    : url.pathname + url.search;
};

// Cookies belong to one domain, so a page calls the API on its own address.
// MCP discovery is advertised on the main address only
export const siteAddresses = (host?: string | null) => {
  const api = process.env.NEXT_PUBLIC_BACKEND_URL!;
  const mcpUrl = process.env.MCP_URL;
  if (!isRussianHost(host)) {
    return {
      backendUrl: api,
      frontEndUrl: process.env.FRONTEND_URL!,
      mcpUrl,
      otherSiteUrl: otherSite(host),
    };
  }
  return {
    backendUrl: russianOrigin() + new URL(api).pathname.replace(/\/+$/, ''),
    frontEndUrl: russianOrigin()!,
    mcpUrl: mcpUrl || api,
    otherSiteUrl: otherSite(host),
  };
};

// a sign-in provider returns to the main address only, its state tells where
// it started (the "." is in no random id)
const RUSSIAN_LOGIN = 'login-ru.';

export const loginState = (host: string | undefined, id: string) =>
  `${isRussianHost(host) ? RUSSIAN_LOGIN : 'login-'}${id}`;

export const isRussianLoginState = (state?: string | null) =>
  !!state?.startsWith(RUSSIAN_LOGIN);

// The same path and query on the Russian address. The parts are set one by
// one, so a path starting with "//" cannot name another host
export const toRussianSite = (path: string, search: string) => {
  const url = new URL(russianOrigin()!);
  url.pathname = path;
  url.search = search;
  return url.toString();
};

export const appHome = (isGeneral: boolean) =>
  isGeneral ? '/launches' : '/analytics';
