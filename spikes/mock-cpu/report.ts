import { type Step, stepNames } from './steps'

export type Sample = {
  step: Step
  /** Restarts of the Worker. The first request after one also pays for compiling the code. */
  round: number
  cpuMs: number
  outcome: string
}

const limitMs = 10

const show = (cpuMs: number) => (Number.isFinite(cpuMs) ? cpuMs.toFixed(1) : '—')

const percentile = (sorted: number[], share: number) =>
  sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * share) - 1)] ?? Number.NaN

/** A Markdown table. The first request of every round is counted apart from the rest. */
export function report(samples: Sample[]) {
  const seen = new Set<string>()
  const rows = (Object.keys(stepNames) as Step[]).map((step) => {
    const own = samples.filter((sample) => sample.step === step)
    const first: number[] = []
    const later: number[] = []
    for (const { round, cpuMs } of own) {
      const key = `${step} ${round}`
      if (seen.has(key)) later.push(cpuMs)
      else first.push(cpuMs)
      seen.add(key)
    }
    later.sort((a, b) => a - b)
    const all = [...first, ...later]
    const cells = [
      show(percentile(later, 0.5)),
      show(percentile(later, 0.95)),
      show(Math.max(...later)),
      show(Math.max(...first)),
      `${all.filter((cpuMs) => cpuMs > limitMs).length}/${all.length}`,
      own.filter(({ outcome }) => outcome !== 'ok').length,
    ]
    return `| ${stepNames[step]} | ${cells.join(' | ')} |`
  })
  return [
    '| Amal | Mediana, ms | 95%, ms | Eng ko‘pi, ms | Yangi ishga tushganda birinchisi (eng ko‘pi), ms | 10 ms dan oshgani | Xato |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...rows,
  ].join('\n')
}
