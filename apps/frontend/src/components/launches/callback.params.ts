import {
  isMainHost,
  russianOrigin,
  toRussianSite,
} from '@gitroom/helpers/subdomain/site';

// The connection state and code, in whatever parameters the platform used
export const callbackParams = (provider: string, searchParams: any) => {
  if (provider === 'mewe') {
    return {
      state: searchParams.state || '',
      code: searchParams.loginRequestToken || '',
      refresh: searchParams.refresh || '',
    };
  }
  if (provider === 'x') {
    return {
      // a sign-in cancelled on X comes back with only `denied`, the oauth_token
      state:
        searchParams.oauth_token ||
        searchParams.denied ||
        searchParams.state ||
        '',
      code: searchParams.oauth_verifier || searchParams.code || '',
      refresh: searchParams.refresh || '',
    };
  }

  if (provider === 'tiktok-business') {
    // The TikTok Business API redirects back with `auth_code` instead of `code`
    return {
      state: searchParams.state || '',
      code: searchParams.auth_code || searchParams.code || '',
      refresh: searchParams.refresh || '',
    };
  }

  if (provider === 'vk' || provider === 'vk-community') {
    return {
      ...searchParams,
      state: searchParams.state || '',
      code: searchParams.code + '&&&&' + searchParams.device_id,
    };
  }

  // A sign-in cancelled or denied on the platform comes back without a code
  return { ...searchParams, code: searchParams.code || '' };
};

// A platform returns to the main address, the session of a connection started
// on the Russian one lives there: the address to send the browser to, if any
export const russianReturnUrl = async (
  host: string | null,
  provider: string,
  searchParams: Record<string, string | string[] | undefined>,
  siteOfState: (state: string) => Promise<string>
) => {
  const { state } = callbackParams(provider, searchParams);
  if (!russianOrigin() || !isMainHost(host) || !state) {
    return null;
  }

  // unreachable backend: the callback page says what is wrong
  const site = await siteOfState(String(state)).catch((): null => null);
  if (site !== russianOrigin()) {
    return null;
  }

  const query = new URLSearchParams(
    Object.entries(searchParams).flatMap(([key, value]) =>
      [value ?? []].flat().map((item) => [key, item])
    )
  );
  return toRussianSite(
    `/integrations/social/${encodeURIComponent(provider)}`,
    query.toString()
  );
};
