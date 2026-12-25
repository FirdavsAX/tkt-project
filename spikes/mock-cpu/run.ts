import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { cpus } from 'node:os'
import { measureCloudflare } from './cloudflare'
import { prepareDataset } from './dataset'
import { measureLocal } from './local'
import { report } from './report'
import { takeMock } from './steps'

const rounds = 5
const studentsPerRound = 10

const target = process.argv[2]
const given = process.env.DATABASE_URL
if (!given || (target !== 'local' && target !== 'cloudflare')) {
  throw new Error('Usage: DATABASE_URL=<empty database> pnpm mock:local or pnpm mock:cloudflare')
}

// Neon has two addresses for one database: migrations need the direct one, the Worker the pooled one.
const databaseUrl = given.replace('-pooler.', '.')
const workerUrl =
  target === 'cloudflare' ? databaseUrl.replace(/@([^.]+)\./, '@$1-pooler.') : databaseUrl

for (const command of ['db:migrate', 'db:seed']) {
  const { status } = spawnSync('pnpm', ['--filter', '@exam-prep/api', command], {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: databaseUrl },
  })
  if (status !== 0) throw new Error(`${command} failed`)
}

const secret = randomBytes(32).toString('hex')
const { assessmentId, students } = await prepareDataset(
  databaseUrl,
  rounds * studentsPerRound,
  secret,
)
const failures: string[] = []
const measure = target === 'local' ? measureLocal : measureCloudflare
const samples = await measure({ databaseUrl: workerUrl, secret, rounds }, async (round, send) => {
  const start = round * studentsPerRound
  for (const student of students.slice(start, start + studentsPerRound)) {
    try {
      await takeMock(send, assessmentId, student)
    } catch (error) {
      if (target === 'local') throw error
      // Cloudflare may stop a request that is over the limit. That is a result, so the rest goes on.
      failures.push(String(error))
    }
  }
  console.log(`${round + 1}/${rounds}`)
})

console.log(
  target === 'local'
    ? `\nLOKAL o‘lchov (${cpus()[0]?.model.trim()}). Bu Cloudflare natijasi emas.\n`
    : `\nCloudflare o‘lchovi, ${new Date().toISOString().slice(0, 10)}.\n`,
)
console.log(report(samples))
if (failures.length > 0) {
  console.log(`\nOxirigacha yetmagan urinishlar: ${failures.length}/${students.length}`)
  for (const failure of new Set(failures)) console.log(`- ${failure}`)
}
