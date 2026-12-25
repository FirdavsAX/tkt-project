import { neonConfig } from '@neondatabase/serverless'
import worker from '../../apps/api/src/index'
import { ports, telegramUrl } from './settings'

// The deployed Worker, unchanged. Only the two outside addresses lead to this machine.
neonConfig.wsProxy = () => `localhost:${ports.database}`
neonConfig.useSecureWebSocket = false
neonConfig.pipelineTLS = false
neonConfig.pipelineConnect = false

const realFetch = globalThis.fetch
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input)
  if (!url.hostname.endsWith('.telegram.org')) return realFetch(input, init)
  return realFetch(`${telegramUrl}${url.pathname}`, init)
}

export default worker
