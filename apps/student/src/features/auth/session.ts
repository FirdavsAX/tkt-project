import { createIdentitySession } from '@exam-prep/app-core'
import { telegramVault } from './vault'

export const sessionSource = createIdentitySession(telegramVault)
