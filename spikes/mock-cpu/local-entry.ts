import { neonConfig } from '@neondatabase/serverless'
import api from '../../apps/api/src/index'
import { databaseProxyPort } from './local-ports'

// The driver speaks WebSocket, so locally a small proxy passes its bytes to a plain PostgreSQL.
neonConfig.wsProxy = () => `127.0.0.1:${databaseProxyPort}`
neonConfig.useSecureWebSocket = false

// Cloudflare counts requests outside the Worker. Locally nothing does.
const unlimited = { limit: async () => ({ success: true }) }
const limits = {
  PUBLIC_RATE_LIMIT: unlimited,
  USER_RATE_LIMIT: unlimited,
  STRICT_RATE_LIMIT: unlimited,
}

export default {
  fetch: (request, env, context) => api.fetch(request, { ...env, ...limits }, context),
} satisfies ExportedHandler<Parameters<typeof api.fetch>[1]>
