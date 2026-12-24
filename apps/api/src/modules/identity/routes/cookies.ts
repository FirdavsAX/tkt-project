import type { Context } from 'hono'
import { deleteCookie, setCookie } from 'hono/cookie'
import type { AppEnv } from '../../../module'

export const refreshCookie = 'refresh_token'
export const webSignInCookie = 'web_sign_in'

type CookieName = typeof refreshCookie | typeof webSignInCookie

const options = (c: Context<AppEnv>) =>
  ({
    path: '/v1/identity',
    httpOnly: true,
    sameSite: 'Strict',
    // Some browsers refuse secure cookies on a plain local address.
    secure: !['localhost', '127.0.0.1'].includes(new URL(c.req.url).hostname),
  }) as const

export const saveCookie = (
  c: Context<AppEnv>,
  name: CookieName,
  value: string,
  maxAgeSeconds: number,
) => setCookie(c, name, value, { ...options(c), maxAge: maxAgeSeconds })

export const clearCookie = (c: Context<AppEnv>, name: CookieName) =>
  deleteCookie(c, name, options(c))
