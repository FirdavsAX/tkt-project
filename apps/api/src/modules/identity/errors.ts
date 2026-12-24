import type { IdentityErrorCode } from '@exam-prep/contracts/identity'
import { AppError } from '../../core/errors'

const errors = {
  sign_in_invalid: [401, 'Telegram did not confirm this sign-in'],
  session_ended: [401, 'The session is over'],
  session_paused: [409, 'The account is in use on another device'],
  device_replacement_limit: [409, 'No device replacements are left'],
  own_admin_role: [409, 'An admin cannot take the admin role from themselves'],
} as const satisfies Record<IdentityErrorCode, readonly [401 | 409, string]>

export function identityError(code: IdentityErrorCode) {
  const [status, message] = errors[code]
  return new AppError(status, code, message)
}
