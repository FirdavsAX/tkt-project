// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { act, type ReactNode } from 'react'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createI18n } from '../i18n'
import {
  Button,
  Dialog,
  LessonText,
  List,
  ListItem,
  Matching,
  MultipleChoice,
  ProgressRing,
  Table,
  TextField,
  ToastProvider,
  useToast,
} from '.'

// jsdom has no modal dialogs.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true
}
HTMLDialogElement.prototype.close = function () {
  this.open = false
}

let i18n: Awaited<ReturnType<typeof createI18n>>
beforeEach(async () => {
  i18n = await createI18n({})
  await i18n.changeLanguage('en')
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const show = (ui: ReactNode) => render(<I18nextProvider i18n={i18n}>{ui}</I18nextProvider>)

const options = [
  { id: 'x', text: 'Drilling' },
  { id: 'y', text: 'Eliciting' },
  { id: 'z', text: 'Recasting' },
]
const question = { prompt: 'Which one?', options, contentLang: 'en' }

test('multiple choice reports the chosen option and shows no result before review', () => {
  const onChange = vi.fn()
  show(<MultipleChoice {...question} value="x" onChange={onChange} />)
  fireEvent.click(screen.getByRole('radio', { name: 'B Eliciting' }))
  expect(onChange).toHaveBeenCalledExactlyOnceWith('y')
  expect(screen.queryByText(/correct/i)).toBeNull()
})

test('multiple choice is locked in review and names the wrong and the correct answer', () => {
  show(
    <MultipleChoice
      {...question}
      value="x"
      onChange={vi.fn()}
      review={{ correctOptionId: 'z', explanation: 'Because.' }}
    />,
  )
  for (const radio of screen.getAllByRole<HTMLInputElement>('radio'))
    expect(radio.disabled).toBe(true)
  screen.getByRole('radio', { name: 'A Drilling Your answer' })
  screen.getByRole('radio', { name: 'C Recasting Correct answer' })
  screen.getByText('Because.')
})

test('an unanswered question says so in review', () => {
  show(<MultipleChoice {...question} value={null} review={{ correctOptionId: 'z' }} />)
  screen.getByText('Not answered')
})

test('matching answers each question on its own, and an option can be used twice', () => {
  const onChange = vi.fn()
  show(
    <Matching
      instructions="Match them."
      options={options}
      questions={[
        { id: 'q1', prompt: 'First' },
        { id: 'q2', prompt: 'Second' },
      ]}
      value={{ q1: 'y' }}
      onChange={onChange}
      startNumber={11}
      contentLang="en"
    />,
  )
  const second = within(screen.getByRole('group', { name: /12\.\s*Second/ }))
  fireEvent.click(second.getByRole('radio', { name: 'B. Eliciting' }))
  expect(onChange).toHaveBeenCalledExactlyOnceWith('q2', 'y')
  const first = within(screen.getByRole('group', { name: /11\.\s*First/ }))
  expect(first.getByRole<HTMLInputElement>('radio', { name: 'B. Eliciting' }).checked).toBe(true)
})

test('lesson text never runs HTML or script links', () => {
  const { container } = show(
    <LessonText
      contentLang="en"
      markdown={'# Title\n\n<img src=x onerror="alert(1)">\n\n[link](javascript:alert(1))'}
    />,
  )
  expect(container.querySelector('img, h1')).toBeNull()
  expect(container.querySelector('a')?.getAttribute('href')).toBe('')
  screen.getByRole('heading', { level: 2, name: 'Title' })
})

test('a loading button does not submit its form again', () => {
  const onSubmit = vi.fn((event) => event.preventDefault())
  const form = (loading: boolean) => (
    <form onSubmit={onSubmit}>
      <Button type="submit" loading={loading}>
        Save
      </Button>
    </form>
  )
  show(form(true))
  fireEvent.click(screen.getByRole('button'))
  expect(onSubmit).not.toHaveBeenCalled()
  cleanup()
  show(form(false))
  fireEvent.click(screen.getByRole('button'))
  expect(onSubmit).toHaveBeenCalledOnce()
})

test('a field connects its hint and error to the input', () => {
  show(<TextField label="Name" hint="Shown in the list." error="Enter a name." />)
  const input = screen.getByLabelText('Name')
  const described = input.getAttribute('aria-describedby')?.split(' ') ?? []
  expect(described.map((id) => document.getElementById(id)?.textContent)).toEqual([
    'Shown in the list.',
    'Enter a name.',
  ])
  expect(input.getAttribute('aria-invalid')).toBe('true')
})

test('a dialog closes on Escape, but not when a file field inside it is cancelled', () => {
  const onClose = vi.fn()
  show(
    <Dialog open title="Upload" onClose={onClose}>
      <input type="file" aria-label="File" />
    </Dialog>,
  )
  fireEvent(screen.getByLabelText('File'), new Event('cancel', { bubbles: true }))
  expect(onClose).not.toHaveBeenCalled()
  fireEvent(screen.getByRole('dialog', { name: 'Upload' }), new Event('cancel'))
  expect(onClose).toHaveBeenCalledOnce()
})

test('a sorted table column reverses its direction', () => {
  const onSortChange = vi.fn()
  show(
    <Table
      caption="Topics"
      columns={[{ id: 'name', header: 'Name', cell: (row: string) => row, sortable: true }]}
      rows={['Lexis']}
      rowKey={(row) => row}
      sort={{ columnId: 'name', direction: 'ascending' }}
      onSortChange={onSortChange}
    />,
  )
  expect(screen.getByRole('columnheader').getAttribute('aria-sort')).toBe('ascending')
  fireEvent.click(screen.getByRole('button', { name: 'Name' }))
  expect(onSortChange).toHaveBeenCalledWith({ columnId: 'name', direction: 'descending' })
})

test.each([
  [199, 200, '99'],
  [0, 0, '0'],
  [5, 4, '100'],
])('progress of %i out of %i is %s%%', (value, max, expected) => {
  show(<ProgressRing label="Module" value={value} max={max} />)
  expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(expected)
})

function Trigger() {
  const showToast = useToast()
  return (
    <Button
      onClick={() => {
        showToast('Saved')
        showToast('Not sent', 'danger')
      }}
    >
      Go
    </Button>
  )
}

test('a success toast leaves by itself and a failure stays until closed', () => {
  vi.useFakeTimers()
  show(
    <ToastProvider>
      <Trigger />
    </ToastProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Go' }))
  act(() => vi.advanceTimersByTime(60_000))
  expect(screen.queryByText('Saved')).toBeNull()
  screen.getByText('Not sent')
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.queryByText('Not sent')).toBeNull()
})

test('a list row names its item and keeps the action apart from the link', () => {
  show(
    <List label="Lessons">
      <ListItem title={<a href="/one">Nouns</a>} note="12 minutes" end={<Button>Remove</Button>} />
    </List>,
  )
  const row = within(screen.getByRole('list', { name: 'Lessons' })).getByRole('listitem')
  expect(within(row).getByRole('link').textContent).toBe('Nouns')
  within(row).getByRole('button', { name: 'Remove' })
})

test('a busy button keeps its name and ignores clicks', () => {
  const onClick = vi.fn()
  show(
    <Button loading onClick={onClick}>
      Save
    </Button>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(onClick).not.toHaveBeenCalled()
})
