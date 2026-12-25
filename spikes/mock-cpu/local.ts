import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createWebSocketStream, WebSocketServer } from 'ws'
import { databaseProxyPort, workerPort } from './local-ports'
import type { Sample } from './report'
import { markHeader, type Send } from './steps'

/** The package has no types. It exports the path of the program. */
const workerd: string = createRequire(import.meta.url)('workerd').default

/** CPU time of all threads of the local Worker process, in ms. Linux only. */
function cpuMs(pid: number) {
  let total = 0
  for (const thread of readdirSync(`/proc/${pid}/task`)) {
    const [nanoseconds] = readFileSync(`/proc/${pid}/task/${thread}/schedstat`, 'utf8').split(' ')
    total += Number(nanoseconds) / 1e6
  }
  return total
}

/** Settings of `workerd`, the engine Cloudflare runs Workers on. */
const workerConfig = (env: { databaseUrl: string; secret: string }) => `
using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (
  services = [
    (name = "api", worker = (
      modules = [(name = "main", esModule = embed "local-entry.js")],
      compatibilityDate = "2026-12-01",
      globalOutbound = "network",
      bindings = [
        (name = "DATABASE_URL", text = ${JSON.stringify(env.databaseUrl)}),
        (name = "SESSION_SECRET", text = ${JSON.stringify(env.secret)}),
      ],
    )),
    (name = "network", network = (allow = ["private", "public"])),
  ],
  sockets = [(name = "http", address = "127.0.0.1:${workerPort}", http = (), service = "api")],
);`

/** Connecting does not start any of the Worker's code, so the first request stays a cold one. */
async function waitForPort() {
  for (let attempt = 0; attempt < 100; attempt++) {
    const isOpen = await new Promise<boolean>((resolve) => {
      const socket = connect(workerPort, '127.0.0.1')
      socket.on('connect', () => resolve(true)).on('error', () => resolve(false))
      socket.on('connect', () => socket.destroy())
    })
    if (isOpen) return
    await sleep(100)
  }
  throw new Error('The local Worker did not start')
}

/** Waits until the work after the response, such as closing the connection, is over. */
async function settledCpuMs(pid: number) {
  let last = cpuMs(pid)
  for (;;) {
    await sleep(40)
    const now = cpuMs(pid)
    if (now - last < 0.1) return now
    last = now
  }
}

export async function measureLocal(
  env: { databaseUrl: string; secret: string; rounds: number },
  work: (round: number, send: Send) => Promise<void>,
): Promise<Sample[]> {
  if (process.platform !== 'linux') throw new Error('The local measurement works on Linux only')
  const url = new URL(env.databaseUrl)
  const outdir = mkdtempSync(join(tmpdir(), 'mock-cpu-'))
  const proxy = new WebSocketServer({ host: '127.0.0.1', port: databaseProxyPort })
  proxy.on('connection', (socket) => {
    const tcp = connect(Number(url.port || 5432), url.hostname)
    const stream = createWebSocketStream(socket)
    tcp.on('error', () => socket.close())
    stream.on('error', () => tcp.destroy())
    stream.pipe(tcp).pipe(stream)
  })

  const samples: Sample[] = []
  try {
    // The same bundler and settings as a deploy.
    const build = spawnSync(
      'wrangler',
      ['deploy', 'mock-cpu/local-entry.ts', '--config', 'mock-cpu/wrangler.jsonc'].concat(
        '--dry-run',
        '--outdir',
        outdir,
      ),
      { encoding: 'utf8' },
    )
    if (build.status !== 0) throw new Error(`The build failed:\n${build.stdout}${build.stderr}`)

    writeFileSync(join(outdir, 'config.capnp'), workerConfig(env))

    for (let round = 0; round < env.rounds; round++) {
      const worker = spawn(workerd, ['serve', join(outdir, 'config.capnp')], { stdio: 'inherit' })
      try {
        await waitForPort()
        const pid = worker.pid
        if (!pid) throw new Error('The local Worker did not start')
        await work(round, async (step, path, init) => {
          const before = await settledCpuMs(pid)
          const headers = new Headers(init.headers)
          headers.set(markHeader, step)
          const response = await fetch(`http://127.0.0.1:${workerPort}${path}`, {
            ...init,
            headers,
          })
          const body = await response.arrayBuffer()
          const cpu = (await settledCpuMs(pid)) - before
          samples.push({ step, round, cpuMs: cpu, outcome: response.ok ? 'ok' : 'error' })
          return new Response(body.byteLength ? body : null, { status: response.status })
        })
      } finally {
        worker.kill()
        await once(worker, 'exit')
      }
    }
  } finally {
    proxy.close()
    rmSync(outdir, { recursive: true, force: true })
  }
  return samples
}
