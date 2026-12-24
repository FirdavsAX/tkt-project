import { expect, test } from 'vitest'
import { fileLinkSeconds, isFileLinkValid, signFileLink } from './file-link'
import { isCompleteOrder, planPublish } from './lesson'

test('publishing takes the draft first, then restores an archived lesson', () => {
  const draftVersionId = 'draft'
  const publishedVersionId = 'published'
  expect(planPublish({ status: 'published', draftVersionId, publishedVersionId })).toEqual({
    kind: 'publish_draft',
    versionId: 'draft',
  })
  expect(planPublish({ status: 'archived', draftVersionId: null, publishedVersionId })).toEqual({
    kind: 'restore',
    versionId: 'published',
  })
  expect(planPublish({ status: 'published', draftVersionId: null, publishedVersionId }).kind).toBe(
    'nothing_to_publish',
  )
})

test('an order must name every item exactly once', () => {
  expect(isCompleteOrder(['a', 'b'], ['b', 'a'])).toBe(true)
  for (const wrong of [['a'], ['a', 'a'], ['a', 'c'], ['a', 'b', 'c']]) {
    expect(isCompleteOrder(['a', 'b'], wrong)).toBe(false)
  }
})

const secret = 'a-test-secret-of-at-least-32-characters'
const now = new Date('2027-01-01T00:00:00Z')

test('a file link works until its time is over and only for its own file', async () => {
  const link = { resourceId: 'one', ...(await signFileLink(secret, 'one', now)) }
  const after = (seconds: number) => new Date(now.getTime() + seconds * 1000)
  expect(await isFileLinkValid(secret, link, after(fileLinkSeconds - 1))).toBe(true)
  expect(await isFileLinkValid(secret, link, after(fileLinkSeconds))).toBe(false)
  for (const forged of [
    { ...link, resourceId: 'two' },
    { ...link, expires: link.expires + 1 },
    { ...link, signature: '0'.repeat(64) },
    { ...link, signature: 'short' },
  ]) {
    expect(await isFileLinkValid(secret, forged, now)).toBe(false)
  }
  expect(await isFileLinkValid(`${secret}!`, link, now)).toBe(false)
})

test('a missing or short secret never signs', async () => {
  for (const weak of ['', 'short', undefined as unknown as string]) {
    await expect(signFileLink(weak, 'one', now)).rejects.toThrow('FILE_LINK_SECRET')
  }
})
