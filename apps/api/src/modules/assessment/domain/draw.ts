import type { BlueprintRule } from '@exam-prep/contracts/assessment-authoring'

export interface PoolQuestion {
  id: string
  /** Matching questions with the same set are only ever drawn together. */
  setId: string | null
  topicId: string | null
  difficulty: BlueprintRule['difficulty'] | null
}

/** Returns a number from 0 up to 1, like `Math.random`. */
export type Random = () => number

/** Questions still wanted, or offered by a set, per blueprint rule. */
type Counts = number[]

/** Far above any real test. It only keeps a hostile mix of sets from using up the Worker's time. */
const maxSteps = 50_000

export const cellOf = (item: { topicId: string | null; difficulty: string | null }) =>
  `${item.topicId} ${item.difficulty}`

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

function shuffle<T>(items: readonly T[], random: Random): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j] as T, result[i] as T]
  }
  return result
}

/**
 * Chooses sets so that single questions can fill exactly what is left. Returns the chosen indexes,
 * or null when no choice works.
 */
function chooseSets(sets: Counts[], demand: Counts, singles: Counts, random: Random) {
  // What the sets from each index on, and all single questions, can still give.
  const supply: Counts[] = [singles]
  for (const set of sets.toReversed()) {
    const next = supply[0] as Counts
    supply.unshift(next.map((count, cell) => count + (set[cell] ?? 0)))
  }
  const failed = new Set<string>()
  let steps = 0

  const visit = (index: number, wanted: Counts): number[] | null => {
    const available = supply[index] as Counts
    if (wanted.some((count, cell) => count < 0 || count > (available[cell] ?? 0))) return null
    const set = sets[index]
    if (!set) return []
    const state = `${index}:${wanted.join()}`
    if (failed.has(state) || ++steps > maxSteps) return null

    const take = () => {
      const rest = visit(
        index + 1,
        wanted.map((count, cell) => count - (set[cell] ?? 0)),
      )
      return rest && [index, ...rest]
    }
    const skip = () => visit(index + 1, wanted)
    // A set is as likely as a single question of the same rules, so neither kind crowds out the other.
    const touched = (counts: Counts) => sum(counts.filter((_, cell) => (set[cell] ?? 0) > 0))
    const takeFirst = random() * touched(available) < touched(wanted)
    const chosen = takeFirst ? (take() ?? skip()) : (skip() ?? take())
    if (!chosen) failed.add(state)
    return chosen
  }
  return visit(0, demand)
}

/** Groups sets that share a rule, directly or through other sets. Groups do not affect each other. */
function groupSets(sets: Counts[]): number[][] {
  let groups: { cells: Set<number>; members: number[] }[] = []
  for (const [index, set] of sets.entries()) {
    const cells = new Set(set.flatMap((count, cell) => (count > 0 ? [cell] : [])))
    const joined = groups.filter((group) => [...cells].some((cell) => group.cells.has(cell)))
    groups = groups.filter((group) => !joined.includes(group))
    groups.push({
      cells: new Set([...cells, ...joined.flatMap((group) => [...group.cells])]),
      members: [...joined.flatMap((group) => group.members), index],
    })
  }
  return groups.map((group) => group.members)
}

/**
 * Draws what the blueprint asks for and keeps the order of the pool. A matching set is taken whole
 * or not at all. Returns null when the pool cannot fill the blueprint. An empty blueprint takes
 * every question.
 */
export function drawQuestions<T extends PoolQuestion>(
  pool: readonly T[],
  blueprint: readonly BlueprintRule[],
  random: Random,
): T[] | null {
  if (blueprint.length === 0) return [...pool]
  const demand = blueprint.map((rule) => rule.questionCount)
  const cells = new Map(blueprint.map((rule, index) => [cellOf(rule), index]))

  const singles: T[][] = blueprint.map(() => [])
  const bySet = new Map<string, T[]>()
  for (const question of pool) {
    if (question.setId) {
      bySet.set(question.setId, [...(bySet.get(question.setId) ?? []), question])
    } else {
      singles[cells.get(cellOf(question)) ?? -1]?.push(question)
    }
  }
  // A set with a question outside the blueprint can never be taken.
  const sets = [...bySet.values()]
    .filter((members) => members.every((question) => cells.has(cellOf(question))))
    .map((members) => {
      const counts = blueprint.map(() => 0)
      for (const question of members) {
        const cell = cells.get(cellOf(question)) ?? 0
        counts[cell] = (counts[cell] ?? 0) + 1
      }
      return { members, counts }
    })

  const wanted = [...demand]
  const drawn = new Set<string>()
  for (const group of groupSets(sets.map((set) => set.counts))) {
    // Only the rules this group touches, so an unfillable rule elsewhere costs nothing here.
    const touched = demand.flatMap((_, cell) =>
      group.some((index) => (sets[index]?.counts[cell] ?? 0) > 0) ? [cell] : [],
    )
    const pick = (counts: Counts) => touched.map((cell) => counts[cell] ?? 0)
    const choose = (order: number[], source: Random) =>
      chooseSets(
        order.map((index) => pick(sets[index]?.counts ?? [])),
        pick(demand),
        pick(singles.map((questions) => questions.length)),
        source,
      )?.map((position) => order[position] as number)
    // The fixed second try is the one the publishing check made, whatever the random one met.
    const chosen = choose(shuffle(group, random), random) ?? choose(group, () => 0)
    if (!chosen) return null
    for (const index of chosen) {
      const set = sets[index]
      for (const question of set?.members ?? []) drawn.add(question.id)
      for (const [cell, count] of set?.counts.entries() ?? []) {
        wanted[cell] = (wanted[cell] ?? 0) - count
      }
    }
  }
  for (const [cell, questions] of singles.entries()) {
    const count = wanted[cell] ?? 0
    if (count > questions.length) return null
    for (const question of shuffle(questions, random).slice(0, count)) drawn.add(question.id)
  }
  return pool.filter((question) => drawn.has(question.id))
}
