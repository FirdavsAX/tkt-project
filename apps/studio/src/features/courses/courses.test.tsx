// @vitest-environment jsdom
import { createTestApp } from '@exam-prep/app-core/testing'
import type { CourseList, Topic } from '@exam-prep/contracts/catalog'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Outlet } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { routes } from './routes'
import { toSlug } from './slug'

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })

// jsdom has no modal dialogs.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true
}
HTMLDialogElement.prototype.close = function () {
  this.open = false
}

const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`
const [courseId, firstId, secondId, nounId, verbId] = [1, 2, 3, 4, 5].map(uuid) as [
  string,
  string,
  string,
  string,
  string,
]
const studio = '/v1/catalog/studio'
const modulePage = `/courses/modules/${firstId}`

const module = (id: string, title: string) => ({
  id,
  slug: toSlug(title),
  title,
  description: null,
  hasAccess: false,
})

let courses: CourseList['courses']
let topics: Topic[]
let answers: Record<string, (body: never) => unknown>
let requests: { route: string; body: unknown }[]

beforeEach(() => {
  requests = []
  courses = [
    {
      id: courseId,
      slug: 'grammar',
      title: 'Grammar',
      description: 'About words',
      modules: [module(firstId, 'First'), module(secondId, 'Second')],
    },
  ]
  topics = [
    { id: nounId, title: 'Nouns' },
    { id: verbId, title: 'Verbs' },
  ]
  answers = {
    'GET /v1/catalog/courses': () => ({ courses }),
    [`GET ${studio}/modules/${firstId}/topics`]: () => ({ topics }),
  }
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const route = `${init.method} ${path}`
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined
    requests.push({ route, body })
    const result = await (answers[route] ?? (() => refuse(404, 'not_found')))(body as never)
    if (result instanceof Response) return result
    return result === undefined ? new Response(null, { status: 204 }) : Response.json(result)
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function open(path = '/courses') {
  const { element } = await createTestApp({
    shell: <Outlet />,
    sections: [],
    features: routes,
    localeFiles,
    roles: ['methodist'],
    path,
  })
  render(element)
}

const refuse = (status: number, code: string) =>
  Response.json({ error: { code, message: '' } }, { status })
const created = () => Response.json({ id: uuid(50) }, { status: 201 })
const sent = (route: string) => requests.filter((request) => request.route === route)
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const dialog = () => within(screen.getByRole('dialog'))
const submit = (name: string) => fireEvent.click(dialog().getByRole('button', { name }))
const type = (label: string, value: string) =>
  fireEvent.change(dialog().getByLabelText(label), { target: { value } })

test.each([
  ['TKT: Module 1', 'tkt-module-1'],
  ['  Oʻqish va gʻoya — I qism ', 'oqish-va-goya-i-qism'],
  ['Café', 'cafe'],
  ['Модул', ''],
  [`${'a'.repeat(59)} b`, 'a'.repeat(59)],
])('suggests a slug for %s', (title, slug) => {
  expect(toSlug(title)).toBe(slug)
})

test('creates a course with the suggested short name', async () => {
  const create = `POST ${studio}/courses`
  answers[create] = (body: { slug: string; title: string; description: null }) => {
    courses = [...courses, { ...body, id: uuid(50), modules: [] }]
    return created()
  }
  await open()
  await screen.findByRole('heading', { name: 'Grammar' })
  click('New course')
  submit('Create')
  expect(dialog().getByText('Enter a title.')).toBeDefined()
  expect(sent(create)).toHaveLength(0)

  type('Title', ' Speaking Skills ')
  submit('Create')
  await screen.findByText('Course created')
  expect(sent(create)[0]?.body).toEqual({
    title: 'Speaking Skills',
    slug: 'speaking-skills',
    description: null,
  })
  expect(screen.getByRole('heading', { name: 'Speaking Skills' })).toBeDefined()
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('asks for another short name when it is wrong or taken', async () => {
  const create = `POST ${studio}/courses/${courseId}/modules`
  answers[create] = ({ slug }: { slug: string }) =>
    slug === 'first' ? refuse(409, 'slug_taken') : created()
  await open()
  await screen.findByRole('heading', { name: 'Grammar' })
  click('New module: Grammar')
  type('Title', 'First')
  type('Short name', 'Not a slug')
  submit('Create')
  expect(dialog().getByText(/Use small Latin letters/)).toBeDefined()
  expect(sent(create)).toHaveLength(0)

  type('Short name', 'first')
  submit('Create')
  await dialog().findByText('This short name is taken. Enter another one.')
  type('Short name', 'first-2')
  expect(dialog().queryByText('This short name is taken. Enter another one.')).toBeNull()
  submit('Create')
  await screen.findByText('Module created')
  expect(sent(create)[1]?.body).toEqual({ title: 'First', slug: 'first-2', description: null })
})

test('edits a course without touching its short name', async () => {
  const update = `PATCH ${studio}/courses/${courseId}`
  answers[update] = () => undefined
  await open()
  await screen.findByRole('heading', { name: 'Grammar' })
  click('Edit: Grammar')
  expect(dialog().queryByLabelText('Short name')).toBeNull()
  type('Title', 'Grammar 2')
  type('Description', ' ')
  submit('Save')
  await screen.findByText('Changes saved')
  expect(sent(update)[0]?.body).toEqual({ title: 'Grammar 2', description: null })
})

test('keeps the dialog and its text when saving fails', async () => {
  answers[`PATCH ${studio}/modules/${firstId}`] = () => refuse(403, 'forbidden')
  await open(modulePage)
  await screen.findByRole('heading', { name: 'First' })
  click('Edit the module')
  type('Title', 'New name')
  submit('Save')
  await dialog().findByText('You are not allowed to do this.')
  expect(dialog().getByLabelText<HTMLInputElement>('Title').value).toBe('New name')
})

test('moves a module at once and restores the order after a refusal', async () => {
  const order = `PUT ${studio}/courses/${courseId}/module-order`
  let answer = () => {}
  answers[order] = () =>
    new Promise((resolve) => {
      answer = () => resolve(refuse(409, 'order_outdated'))
    })
  await open()
  await screen.findByRole('link', { name: 'First' })
  const names = () => screen.getAllByRole('link').map(({ textContent }) => textContent)
  click('Move down: First')
  await screen.findByText('First: 2 of 2')
  expect(names()).toEqual(['Second', 'First'])
  answer()
  await screen.findByText(/The list was changed elsewhere/)
  expect(sent(order)[0]?.body).toEqual({ ids: [secondId, firstId] })
  await waitFor(() => expect(names()).toEqual(['First', 'Second']))
})

test('shows the failed and the empty course list', async () => {
  answers['GET /v1/catalog/courses'] = () => refuse(500, 'internal_error')
  await open()
  await screen.findByRole('alert')
  answers['GET /v1/catalog/courses'] = () => ({ courses: [] })
  click('Try again')
  expect(await screen.findByText('No courses yet')).toBeDefined()
})

test('adds topics one after another', async () => {
  const add = `POST ${studio}/modules/${firstId}/topics`
  answers[add] = ({ title }: { title: string }) => {
    if (topics.some((topic) => topic.title === title)) return refuse(409, 'topic_title_taken')
    topics = [...topics, { id: uuid(50), title }]
    return created()
  }
  await open(modulePage)
  const field = await screen.findByLabelText<HTMLInputElement>('New topic')
  const enter = (value: string) => {
    fireEvent.change(field, { target: { value } })
    click('Add topic')
  }
  enter(' ')
  expect(screen.getByText('Enter a title.')).toBeDefined()
  enter('Nouns')
  await screen.findByText('The module already has this topic. Enter another title.')
  enter(' Adverbs ')
  await screen.findByText('Adverbs')
  await waitFor(() => expect(field.value).toBe(''))
  expect(document.activeElement).toBe(field)
  expect(screen.queryByText('Enter a title.')).toBeNull()
  expect(sent(add).at(-1)?.body).toEqual({ title: 'Adverbs' })
})

test('renames and moves a topic', async () => {
  const rename = `PATCH ${studio}/topics/${nounId}`
  const order = `PUT ${studio}/modules/${firstId}/topic-order`
  answers[rename] = ({ title }: { title: string }) => {
    if (title === 'Verbs') return refuse(409, 'topic_title_taken')
    topics = topics.map((topic) => (topic.id === nounId ? { ...topic, title } : topic))
  }
  answers[order] = ({ ids }: { ids: string[] }) => {
    topics = topics.toSorted((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
  }
  await open(modulePage)
  await screen.findByText('Nouns')
  click('Edit: Nouns')
  type('Title', 'Verbs')
  submit('Save')
  await dialog().findByText('The module already has this topic. Enter another title.')
  type('Title', 'Names')
  submit('Save')
  await screen.findByText('Names')
  click('Move down: Names')
  await screen.findByText('Names: 2 of 2')
  await waitFor(() => expect(sent(order)[0]?.body).toEqual({ ids: [verbId, nounId] }))
})

test('says so when the module does not exist', async () => {
  await open(`/courses/modules/${uuid(99)}`)
  expect(await screen.findByText('There is nothing here')).toBeDefined()
})
