import type { BlueprintRule } from '@exam-prep/contracts/assessment-authoring'
import { describe, expect, test } from 'vitest'
import { type CheckedVersion, checkVersion } from './check'
import { drawQuestions, type PoolQuestion } from './draw'

const question = (id: string, topicId = 'a', setId: string | null = null): PoolQuestion => ({
  id,
  setId,
  topicId,
  difficulty: 'easy',
})
const many = (count: number, prefix: string, topicId = 'a', setId: string | null = null) =>
  Array.from({ length: count }, (_, index) => question(`${prefix}${index}`, topicId, setId))
const rule = (questionCount: number, topicId = 'a'): BlueprintRule => ({
  topicId,
  difficulty: 'easy',
  questionCount,
})

/** The same numbers on every run. */
function seeded(seed: number) {
  let state = seed
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
    return state / 2_147_483_648
  }
}

describe('drawing', () => {
  test('gives each rule its number, whole sets and the order of the pool', () => {
    const mixed = [question('m0', 'a', 'mixed'), question('m1', 'b', 'mixed')]
    const pool = [
      ...many(6, 'x'),
      ...many(3, 's', 'a', 's'),
      ...mixed,
      ...many(4, 't', 'b', 't'),
      ...many(4, 'y', 'b'),
      ...many(5, 'z', 'c'),
    ]
    const seen = new Set<string>()
    for (let seed = 1; seed <= 300; seed++) {
      const drawn = drawQuestions(pool, [rule(5), rule(5, 'b')], seeded(seed)) ?? []
      expect(drawn.filter(({ topicId }) => topicId === 'a')).toHaveLength(5)
      expect(drawn.filter(({ topicId }) => topicId === 'b')).toHaveLength(5)
      expect(drawn).toEqual(pool.filter((item) => drawn.includes(item)))
      for (const [setId, size] of [
        ['s', 3],
        ['mixed', 2],
        ['t', 4],
      ] as const) {
        expect([0, size]).toContain(drawn.filter((item) => item.setId === setId).length)
      }
      for (const { id } of drawn) seen.add(id)
    }
    // Everything the blueprint names gets its turn, and nothing else.
    expect(seen.size).toBe(pool.length - 5)
  })

  test('finds the only choice of sets that fits', () => {
    const pool = [
      ...many(4, 'p', 'a', 'p'),
      ...many(3, 'q', 'a', 'q'),
      ...many(3, 'r', 'a', 'r'),
      question('single'),
    ]
    for (let seed = 1; seed <= 50; seed++) {
      const drawn = drawQuestions(pool, [rule(6)], seeded(seed))
      expect(new Set(drawn?.map(({ setId }) => setId))).toEqual(new Set(['q', 'r']))
    }
  })

  test('never splits a set to reach the number', () => {
    expect(drawQuestions(many(5, 's', 'a', 's'), [rule(3)], seeded(1))).toBeNull()
    // The set holds a question that the blueprint does not ask for.
    const mixed = [question('m0', 'a', 'm'), question('m1', 'b', 'm')]
    expect(drawQuestions(mixed, [rule(1)], seeded(1))).toBeNull()
  })

  test('takes every question without a blueprint', () => {
    const pool = many(3, 'x')
    expect(drawQuestions(pool, [], seeded(1))).toEqual(pool)
  })

  test('answers quickly when many rules with sets cannot be filled', () => {
    const topics = Array.from({ length: 30 }, (_, index) => `topic${index}`)
    const pool = topics.flatMap((topic) =>
      Array.from({ length: 6 }, (_, set) => many(5, `${topic}-${set}-`, topic, `${topic}-${set}`)),
    )
    const blueprint = topics.map((topic, index) => rule(index === 29 ? 12 : 15, topic))
    const start = performance.now()
    expect(drawQuestions(pool.flat(), blueprint, seeded(1))).toBeNull()
    expect(performance.now() - start).toBeLessThan(1000)
  })
})

describe('checking', () => {
  const version = (changes: Partial<CheckedVersion> = {}): CheckedVersion => ({
    kind: 'mock',
    questionCount: 4,
    timeLimitMinutes: 10,
    blueprint: [rule(4)],
    questions: many(8, 'x').map((item) => ({ ...item, isPublished: true, isInModule: true })),
    missingSetQuestionIds: [],
    ...changes,
  })
  const usable = (items: PoolQuestion[]) =>
    items.map((item) => ({ ...item, isPublished: true, isInModule: true }))

  test('a full pool has nothing to report', () => {
    expect(checkVersion(version())).toEqual({
      problems: [],
      warnings: [],
      pool: [{ topicId: 'a', difficulty: 'easy', available: 8 }],
    })
  })

  test('a pool below twice the size is only a warning, and only for a mock', () => {
    const small = version({ questions: usable(many(7, 'x')) })
    expect(checkVersion(small)).toMatchObject({
      problems: [],
      warnings: [{ code: 'pool_small', recommended: 8, available: 7 }],
    })
    const practice = version({
      kind: 'practice',
      blueprint: [],
      timeLimitMinutes: null,
      questions: usable(many(4, 'x')),
    })
    expect(checkVersion(practice)).toMatchObject({ problems: [], warnings: [] })
  })

  test('every problem is named with its numbers', () => {
    const problems = (changes: Partial<CheckedVersion>) => checkVersion(version(changes)).problems
    expect(problems({ timeLimitMinutes: null })).toEqual([{ code: 'time_limit_missing' }])
    expect(problems({ blueprint: [] })).toEqual([
      { code: 'question_count_mismatch', required: 4, actual: 8 },
    ])
    expect(problems({ blueprint: [rule(3)] })).toEqual([
      { code: 'blueprint_sum_mismatch', required: 4, actual: 3 },
    ])
    expect(problems({ blueprint: [rule(2), rule(2, 'b')] })).toEqual([
      { code: 'blueprint_short', topicId: 'b', difficulty: 'easy', required: 2, available: 0 },
    ])
    expect(problems({ questions: usable(many(5, 's', 'a', 's')) })).toEqual([
      { code: 'blueprint_splits_set' },
    ])
    expect(problems({ missingSetQuestionIds: ['m'] })).toEqual([
      { code: 'set_incomplete', questionIds: ['m'] },
    ])
  })

  test('questions that are not published or left the module do not fill the blueprint', () => {
    const questions = usable(many(5, 'x')).map((item, index) => ({
      ...item,
      isPublished: index !== 0,
      isInModule: index !== 1,
    }))
    expect(checkVersion(version({ questions })).problems).toEqual([
      { code: 'question_not_published', questionIds: ['x0'] },
      { code: 'question_not_in_module', questionIds: ['x1'] },
      { code: 'blueprint_short', topicId: 'a', difficulty: 'easy', required: 4, available: 3 },
    ])
  })
})
