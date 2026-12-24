import { z } from 'zod'

export const identityErrorCodes = [
  /** Telegram's data is forged, too old or already used. Start sign-in again. */
  'sign_in_invalid',
  /** The session is over. Sign in again. */
  'session_ended',
  /** Another device is in use. `POST /v1/identity/sessions/resume` continues here. */
  'session_paused',
  'device_replacement_limit',
  /** An admin cannot take the admin role from themselves. */
  'own_admin_role',
] as const

export type IdentityErrorCode = (typeof identityErrorCodes)[number]

export const roleSchema = z.enum(['student', 'methodist', 'admin'])
export const languageSchema = z.enum(['uz-Latn', 'en', 'uz-Cyrl'])

export const userSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  roles: z.array(roleSchema),
  language: languageSchema,
})

export type SignedInUser = z.infer<typeof userSchema>

/** A random ID the app creates once and keeps. It is not a hardware fingerprint. */
const deviceInputSchema = z.object({
  clientId: z.uuid(),
  /** Helps the student recognise the device, such as "Chrome, Windows". */
  label: z.string().trim().min(1).max(100).optional(),
})

const signInFields = {
  device: deviceInputSchema,
  /** Used only when this sign-in creates the account. */
  language: languageSchema.optional(),
}

export const miniAppSignInSchema = z.object({
  /** `Telegram.WebApp.initData`, unchanged. */
  initData: z.string().min(1).max(8192),
  ...signInFields,
})

export const startWebSignInSchema = z.object({
  /** The page Telegram returns to. The server accepts only addresses from its settings. */
  redirectUri: z.url().max(500),
})

export const startedWebSignInSchema = z.object({ authorizationUrl: z.url() })

/** `code` and `state` come from the address Telegram returned to. */
export const webSignInSchema = z.object({
  code: z.string().min(1).max(4096),
  state: z.string().min(1).max(200),
  ...signInFields,
})

export const sessionTokensSchema = z.object({
  status: z.literal('signed_in'),
  accessToken: z.string(),
  accessTokenExpiresAt: z.iso.datetime(),
  /** Null on the web, where it is in an HttpOnly cookie. It works once: always keep the newest. */
  refreshToken: z.string().nullable(),
  user: userSchema,
})

export type SessionTokens = z.infer<typeof sessionTokensSchema>

export const deviceSchema = z.object({
  id: z.uuid(),
  label: z.string().nullable(),
  lastSeenAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
})

export const deviceListSchema = z.object({
  devices: z.array(deviceSchema),
  /** Null for staff, who have no limit. */
  limits: z
    .object({
      devices: z.int(),
      replacementsLeft: z.int(),
      /** When the next replacement becomes possible. Null while one is left. */
      nextReplacementAt: z.iso.datetime().nullable(),
    })
    .nullable(),
})

export type DeviceList = z.infer<typeof deviceListSchema>

/** Nobody is signed in yet: the student first chooses which device this one replaces. */
export const deviceLimitReachedSchema = z.object({
  status: z.literal('device_limit'),
  /** Proves the sign-in to `POST /v1/identity/sign-in/replace-device` for a few minutes. */
  ticket: z.string(),
  ...deviceListSchema.shape,
})

export const signInResultSchema = z.discriminatedUnion('status', [
  sessionTokensSchema,
  deviceLimitReachedSchema,
])

export type SignInResult = z.infer<typeof signInResultSchema>

export const replaceDeviceSchema = z.object({
  ticket: z.string().min(1).max(4096),
  /** The device to give up. Its sessions end. */
  deviceId: z.uuid(),
})

/** The Mini App sends its token. The web sends an empty object and the cookie. */
export const refreshTokenSchema = z.object({ refreshToken: z.string().min(1).max(500).optional() })

export const updateProfileSchema = z.object({ language: languageSchema })

export const sessionSchema = z.object({
  id: z.uuid(),
  status: z.enum(['active', 'paused']),
  /** The session of this request. */
  isCurrent: z.boolean(),
  deviceLabel: z.string().nullable(),
  lastUsedAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
})

export const sessionListSchema = z.object({ sessions: z.array(sessionSchema) })

export type SessionList = z.infer<typeof sessionListSchema>

export const accountSchema = userSchema.extend({
  telegramUserId: z.string(),
  createdAt: z.iso.datetime(),
})

export const accountQuerySchema = z.object({
  /** Part of the name, or the exact Telegram ID. */
  search: z.string().trim().min(1).max(100).optional(),
  role: roleSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
})

export type AccountQuery = z.infer<typeof accountQuerySchema>

export const accountListSchema = z.object({
  /** Newest first. */
  users: z.array(accountSchema),
  hasMore: z.boolean(),
})

export type AccountList = z.infer<typeof accountListSchema>

export const accountDetailsSchema = accountSchema.extend(deviceListSchema.shape)

export type AccountDetails = z.infer<typeof accountDetailsSchema>

/** Everybody is a student, so only staff roles are given and taken. */
export const staffRoleSchema = z.enum(['methodist', 'admin'])

export type StaffRole = z.infer<typeof staffRoleSchema>

/** Saved in the audit log. */
const reasonSchema = z.string().trim().min(1).max(1000)

export const changeRoleSchema = z.object({ role: staffRoleSchema, reason: reasonSchema })

export const resetDeviceLimitSchema = z.object({ reason: reasonSchema })
