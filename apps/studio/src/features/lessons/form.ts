import {
  type LessonContent,
  lessonContentSchema,
  type Resource,
  type StudioLesson,
} from '@exam-prep/contracts/catalog'

export type LessonForm = {
  title: string
  topicId: string
  videoLink: string
  explanation: string
  glossary: { localId: string; term: string; definition: string }[]
  resources: Resource[]
}

type Version = NonNullable<StudioLesson['draft']>

export const emptyEntry = () => ({ localId: crypto.randomUUID(), term: '', definition: '' })

export const toForm = (version: Version): LessonForm => ({
  title: version.title,
  topicId: version.topicId ?? '',
  videoLink: version.video ? `https://youtu.be/${version.video.key}` : '',
  explanation: version.explanation ?? '',
  glossary: version.glossary.map((entry) => ({ ...emptyEntry(), ...entry })),
  resources: version.resources,
})

/** The ID in a YouTube link of any usual form, or the ID itself. */
export function youtubeKey(text: string): string | null {
  const value = text.trim()
  const isKey = (key: string | null | undefined): key is string =>
    /^[A-Za-z0-9_-]{11}$/.test(key ?? '')
  if (isKey(value)) return value
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  const [, first, second] = url.pathname.split('/')
  let key: string | null | undefined = null
  if (host === 'youtu.be') key = first
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const isInPath = ['embed', 'shorts', 'live'].includes(first ?? '')
    key = isInPath ? second : url.searchParams.get('v')
  }
  return isKey(key) ? key : null
}

/** What would be sent. A wrong video link gives an empty key, which the contract refuses. */
export const toContent = (form: LessonForm): LessonContent => ({
  title: form.title,
  topicId: form.topicId || null,
  video: form.videoLink.trim()
    ? { provider: 'youtube', key: youtubeKey(form.videoLink) ?? '' }
    : null,
  explanation: form.explanation.trim() ? form.explanation : null,
  glossary: form.glossary.map(({ term, definition }) => ({ term, definition })),
  resourceIds: form.resources.map(({ id }) => id),
})

export const sameForm = (a: LessonForm, b: LessonForm) =>
  JSON.stringify(toContent(a)) === JSON.stringify(toContent(b))

/** Fields the contract refuses, such as `title` or `glossary.2.term`. */
export const problemsOf = (form: LessonForm): ReadonlySet<string> =>
  new Set(
    lessonContentSchema
      .safeParse(toContent(form))
      .error?.issues.map(({ path }) => (path[0] === 'video' ? 'video' : path.join('.'))),
  )

/** The form as the server keeps it, without the spaces around texts. */
export const tidy = (form: LessonForm): LessonForm => {
  const key = youtubeKey(form.videoLink)
  return {
    ...form,
    title: form.title.trim(),
    videoLink: key ? `https://youtu.be/${key}` : '',
    glossary: form.glossary.map((entry) => ({
      ...entry,
      term: entry.term.trim(),
      definition: entry.definition.trim(),
    })),
  }
}
