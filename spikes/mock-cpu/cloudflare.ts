import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import type { Sample } from './report'
import { markHeader, type Send, type Step } from './steps'

const config = ['--config', 'mock-cpu/wrangler.jsonc']

/** What `wrangler tail` prints for one request, as far as it is used here. */
type Trace = {
  outcome: string
  cpuTime?: number
  event?: { request?: { headers?: Record<string, string> } } | null
}

/** `wrangler tail --format json` prints one indented object after another. */
export function readTraces(output: string): Trace[] {
  return [...output.matchAll(/^\{$[\s\S]*?^\}$/gm)].map(([text]) => JSON.parse(text))
}

/** Uploads a new version, which Cloudflare starts from zero. Returns its address. */
function deploy(secretsFile: string, round: number) {
  const { status, stdout, stderr } = spawnSync(
    'wrangler',
    ['deploy', ...config, '--secrets-file', secretsFile, '--var', `SPIKE_ROUND:${round}`],
    { encoding: 'utf8' },
  )
  const [address] = stdout.match(/https:\/\/\S+\.workers\.dev/) ?? []
  if (status !== 0 || !address) throw new Error(`The deploy failed:\n${stdout}${stderr}`)
  return address
}

/** Runs the work against Cloudflare. CPU time comes from Cloudflare's own trace of each request. */
export async function measureCloudflare(
  env: { databaseUrl: string; secret: string; rounds: number },
  work: (round: number, send: Send) => Promise<void>,
): Promise<Sample[]> {
  const folder = mkdtempSync(join(tmpdir(), 'mock-cpu-'))
  const secretsFile = join(folder, 'secrets.json')
  writeFileSync(
    secretsFile,
    JSON.stringify({ DATABASE_URL: env.databaseUrl, SESSION_SECRET: env.secret }),
    { mode: 0o600 },
  )
  const samples: Sample[] = []
  let sent = 0
  try {
    for (let round = 0; round < env.rounds; round++) {
      const address = deploy(secretsFile, round)
      // The very first deploy also has to publish the address.
      await sleep(round === 0 ? 30_000 : 10_000)
      const tail = spawn('wrangler', ['tail', ...config, '--format', 'json'], {
        stdio: ['ignore', 'pipe', 'inherit'],
      })
      let output = ''
      tail.stdout.setEncoding('utf8').on('data', (text: string) => {
        output += text
      })
      try {
        // Nothing may warm the Worker up, so the trace gets time to connect instead of a test request.
        await sleep(10_000)
        await work(round, (step, path, init) => {
          sent++
          const headers = new Headers(init.headers)
          headers.set(markHeader, step)
          return fetch(new URL(path, address), { ...init, headers })
        })
        // The last traces arrive a little late.
        await sleep(10_000)
      } finally {
        tail.kill('SIGINT')
      }
      for (const { outcome, cpuTime, event } of readTraces(output)) {
        const step = event?.request?.headers?.[markHeader] as Step | undefined
        if (!step) continue
        if (cpuTime === undefined) throw new Error('Cloudflare sent no CPU time in the trace')
        samples.push({ step, round, cpuMs: cpuTime, outcome })
      }
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
  console.log(`Cloudflare ${sent} ta so‘rovdan ${samples.length} tasining o‘lchovini berdi.\n`)
  return samples
}
