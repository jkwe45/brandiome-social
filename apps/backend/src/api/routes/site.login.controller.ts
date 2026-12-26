import { Controller, Get, Logger, Query, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { AuthService } from '@gitroom/backend/services/auth/auth.service';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';
import { makeSecureId } from '@gitroom/nestjs-libraries/services/make.secure.id';
import { getCookieUrlFromDomain } from '@gitroom/helpers/subdomain/subdomain.management';
import {
  appHome,
  localPath,
  otherSite,
  siteAddresses,
  SITE_CHECKED_COOKIE,
} from '@gitroom/helpers/subdomain/site';

const STATE_COOKIE = 'site_login';
const CODE_SECONDS = 60;
const STATE_SECONDS = 120;
const YEAR_SECONDS = 60 * 60 * 24 * 365;
const TOKEN = /^[A-Za-z0-9]{32}$/;

const isToken = (value: unknown): value is string =>
  typeof value === 'string' && TOKEN.test(value);
const codeKey = (code: string) => `site-login:${code}`;

// One sign-in for the two addresses of the app. Cookies belong to one domain,
// so an address where the visitor has no session asks the other one:
// start (here) -> issue (there) -> finish (here). The session itself is never
// in a URL, only a code that works once, for a minute, for the address it was
// made for and in the browser that asked
@ApiTags('Auth')
@Controller('/auth/site')
export class SiteLoginController {
  private readonly _logger = new Logger(SiteLoginController.name);

  constructor(private _authService: AuthService) {}

  private setCookie(
    response: Response,
    name: string,
    value: string,
    seconds: number,
    sameSite: 'lax' | 'none' = 'lax'
  ) {
    response.cookie(name, value, {
      domain: getCookieUrlFromDomain(process.env.FRONTEND_URL!),
      path: '/',
      ...(!process.env.NOT_SECURED
        ? { secure: true, httpOnly: true, sameSite }
        : {}),
      expires: new Date(value ? Date.now() + seconds * 1000 : 0),
    });
  }

  private go(response: Response, url: string) {
    response.header('Cache-Control', 'no-store');
    response.header('Referrer-Policy', 'no-referrer');
    return response.redirect(302, url);
  }

  private step(host: string | undefined, name: string, query: object) {
    const params = new URLSearchParams(query as Record<string, string>);
    return `${siteAddresses(host).backendUrl}/auth/site/${name}?${params}`;
  }

  @Get('/start')
  start(
    @Req() req: Request,
    @Query('to') to: string,
    @Res({ passthrough: false }) response: Response
  ) {
    const host = req.headers.host;
    const other = otherSite(host);
    const path = localPath(host, to) || appHome(!!process.env.IS_GENERAL);
    if (!other) {
      return this.go(response, siteAddresses(host).frontEndUrl + path);
    }

    const state = makeSecureId(32);
    this.setCookie(response, STATE_COOKIE, `${state}.${path}`, STATE_SECONDS);
    return this.go(
      response,
      this.step(new URL(other).host, 'issue', { state })
    );
  }

  // on the address where the visitor may have a session
  @Get('/issue')
  async issue(
    @Req() req: Request,
    @Query('state') state: string,
    @Res({ passthrough: false }) response: Response
  ) {
    const other = otherSite(req.headers.host);
    if (!other || !isToken(state)) {
      return this.go(response, siteAddresses(req.headers.host).frontEndUrl);
    }

    const target = new URL(other).host;
    const code = await this.makeCode(req.cookies?.auth, state, target).catch(
      (err) => this.failed(err)
    );
    return this.go(
      response,
      this.step(target, 'finish', { state, ...(code ? { code } : {}) })
    );
  }

  // the visitor still gets the sign-in form
  private failed(err: any): null {
    this._logger.error(`Shared sign-in failed: ${err?.message}`);
    return null;
  }

  private async makeCode(session: string, state: string, target: string) {
    const user = await this._authService.sessionUser(session);
    if (!user) {
      return null;
    }

    const code = makeSecureId(32);
    await ioRedis.set(
      codeKey(code),
      JSON.stringify({
        userId: user.id,
        state,
        target,
        iat: Math.floor(Date.now() / 1000),
      }),
      'EX',
      CODE_SECONDS
    );
    return code;
  }

  @Get('/finish')
  async finish(
    @Req() req: Request,
    @Query('state') state: string,
    @Query('code') code: string,
    @Res({ passthrough: false }) response: Response
  ) {
    const host = req.headers.host;
    const [expected, ...rest] = String(
      req.cookies?.[STATE_COOKIE] || ''
    ).split('.');
    const known = isToken(state) && state === expected;
    const path =
      (known && localPath(host, rest.join('.'))) ||
      appHome(!!process.env.IS_GENERAL);

    this.setCookie(response, STATE_COOKIE, '', 0);
    // signed in or not, the login page does not ask again for a while
    this.setCookie(response, SITE_CHECKED_COOKIE, '1', CODE_SECONDS);

    // a code that came with somebody else's link signs nobody in
    const jwt =
      known && isToken(code)
        ? await this.redeem(code, state, host).catch((err) => this.failed(err))
        : null;
    if (jwt) {
      this.setCookie(response, 'auth', jwt, YEAR_SECONDS, 'none');
      // left from an earlier session of this address, maybe another person's
      this.setCookie(response, 'showorg', '', 0, 'none');
      this.setCookie(response, 'impersonate', '', 0, 'none');
    }
    return this.go(response, siteAddresses(host).frontEndUrl + path);
  }

  private async redeem(code: string, state: string, host?: string) {
    const saved = await ioRedis.getdel(codeKey(code));
    if (!saved) {
      return null;
    }
    const { userId, state: asked, target, iat } = JSON.parse(saved);
    return asked === state && target === host?.toLowerCase()
      ? this._authService.sessionFor(userId, iat)
      : null;
  }
}
