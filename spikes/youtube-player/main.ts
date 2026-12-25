// The product's own code, so the test shows how the lesson screen will behave.
import { isInTelegram, loadTelegram } from '../../apps/student/src/app/telegram'
import {
  embedUrl,
  loadYouTube,
  playerState,
  type YouTubePlayer,
} from '../../apps/student/src/features/lesson/youtube'

const checks = {
  telegram: 'Telegram ichida ochildi',
  script: 'YouTube kodi yuklandi',
  ready: 'Player tayyor bo‘ldi',
  playing: 'Video boshlandi',
  moving: 'Video 3 soniyadan uzoq yurdi',
  paused: 'Pauza ishladi',
  resumed: 'Saqlangan joydan davom etdi',
} as const
type Check = keyof typeof checks

const questions = {
  sound: 'Ovoz eshitiladimi?',
  inline: 'Video sahifaning o‘zida, to‘liq ekranga o‘tmasdan boshlandimi?',
  fullscreen: 'To‘liq ekranga o‘tib, qaytib bo‘ldimi?',
  rotate: 'To‘liq ekranda telefonni yonboshlatganda video kengaydimi?',
  background: 'Boshqa ilovaga o‘tib qaytganda video va sahifa joyidami?',
  noSignIn: 'Video YouTube’ga kirishni so‘ramasdan ochildimi?',
} as const

const passed = new Map<Check, string>()
const answers = new Map<string, string>()
const problems: string[] = []
let videoKey = ''
let startedAt = 0
let resumeFrom = 0
let device = ''
let stopPlayer = () => {}

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const seconds = (value: number) => `${value.toFixed(1)} s`

function render() {
  element('checks').replaceChildren(
    ...(Object.keys(checks) as Check[]).map((check) => {
      const item = document.createElement('li')
      const detail = passed.get(check)
      item.textContent = `${detail === undefined ? '○' : '✓'} ${checks[check]}${detail ? ` (${detail})` : ''}`
      return item
    }),
  )
  element<HTMLTextAreaElement>('report').value = [
    'Video sinovi natijasi',
    device,
    `Video: ${videoKey}`,
    ...(Object.keys(checks) as Check[]).map((check) => {
      const detail = passed.get(check)
      return `${detail === undefined ? 'YO‘Q' : 'HA'} | ${checks[check]}${detail ? ` | ${detail}` : ''}`
    }),
    ...Object.entries(questions).map(([id, text]) => `${answers.get(id) ?? 'JAVOBSIZ'} | ${text}`),
    `Xatolar: ${problems.join('; ') || 'yo‘q'}`,
  ].join('\n')
}

function pass(check: Check, detail = '') {
  if (passed.has(check)) return
  passed.set(check, detail)
  render()
}

function fail(problem: string) {
  problems.push(problem)
  render()
}

/** Takes a key or any common form of a YouTube address. */
function readKey(text: string) {
  const [key] = text.trim().match(/^[\w-]{11}$/) ?? []
  return key ?? text.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/)?.[1]
}

/** Opens the video with the same settings as the lesson screen. */
async function open(from: number) {
  stopPlayer()
  let left = false
  let player: YouTubePlayer | undefined
  const openedAt = performance.now()
  const timer = setInterval(() => {
    const now = player?.getCurrentTime() ?? 0
    if (startedAt >= 0 && now - startedAt > 3) pass('moving', seconds(now))
  }, 500)
  stopPlayer = () => {
    left = true
    clearInterval(timer)
  }
  startedAt = -1

  const iframe = document.createElement('iframe')
  iframe.src = embedUrl(videoKey, from)
  iframe.title = 'Sinov videosi'
  iframe.allow = 'encrypted-media; picture-in-picture; fullscreen'
  iframe.allowFullscreen = true
  iframe.referrerPolicy = 'strict-origin-when-cross-origin'
  element('player').replaceChildren(iframe)

  try {
    const { Player } = await loadYouTube()
    if (left) return
    pass('script')
    player = new Player(iframe, {
      events: {
        onReady: () => pass('ready', seconds((performance.now() - openedAt) / 1000)),
        onStateChange: ({ data }) => {
          const now = player?.getCurrentTime() ?? 0
          if (data === playerState.playing) {
            pass('playing')
            if (startedAt < 0) startedAt = now
            if (from > 0 && Math.abs(now - from) < 5) {
              pass('resumed', `${seconds(from)} kutilgan, ${seconds(now)} chiqdi`)
            }
          }
          if (data === playerState.paused && now > 0) {
            pass('paused', seconds(now))
            resumeFrom = Math.floor(now)
            element<HTMLButtonElement>('resume').disabled = resumeFrom < 1
          }
        },
        onError: ({ data }) => fail(`YouTube xatosi ${data}`),
      },
    })
  } catch {
    fail('YouTube kodi 15 soniyada yuklanmadi')
  }
}

function openChosen() {
  const key = readKey(element<HTMLInputElement>('video').value)
  if (!key) {
    fail('Havola tanilmadi')
    return
  }
  videoKey = key
  for (const check of Object.keys(checks) as Check[]) if (check !== 'telegram') passed.delete(check)
  problems.length = 0
  resumeFrom = 0
  element<HTMLButtonElement>('resume').disabled = true
  render()
  void open(0)
}

element('questions').replaceChildren(
  ...Object.entries(questions).map(([id, text]) => {
    const group = document.createElement('fieldset')
    const legend = document.createElement('legend')
    legend.textContent = text
    group.append(legend)
    for (const answer of ['HA', 'YO‘Q']) {
      const label = document.createElement('label')
      const input = document.createElement('input')
      input.type = 'radio'
      input.name = id
      input.addEventListener('change', () => {
        answers.set(id, answer)
        render()
      })
      label.append(input, answer === 'HA' ? 'Ha' : 'Yo‘q')
      group.append(label)
    }
    return group
  }),
)
element('choose').addEventListener('submit', (event) => {
  event.preventDefault()
  openChosen()
})
element('resume').addEventListener('click', () => void open(resumeFrom))
element('copy').addEventListener('click', async () => {
  const report = element<HTMLTextAreaElement>('report')
  try {
    await navigator.clipboard.writeText(report.value)
    element('copied').textContent = 'Nusxalandi.'
  } catch {
    report.focus()
    report.select()
    element('copied').textContent = 'Matn belgilandi, uni qo‘lda nusxalang.'
  }
})
window.addEventListener('error', ({ message }) => fail(message))

const webApp = (await loadTelegram()) as { platform?: string; version?: string } | undefined
if (isInTelegram()) pass('telegram')
device = [
  `Telegram: ${webApp ? `${webApp.platform} ${webApp.version}` : 'yo‘q'}`,
  `Brauzer: ${navigator.userAgent}`,
  `Manzil: ${window.location.origin}`,
].join('\n')
element('place').textContent = isInTelegram()
  ? 'Telegram ichida ochildi.'
  : 'Bu oddiy brauzer. Sinov uchun sahifani Telegram’dagi bot orqali oching.'
// A public video from YouTube's own player documentation.
element<HTMLInputElement>('video').value =
  new URLSearchParams(window.location.search).get('v') ?? 'M7lc1UVf-VE'
openChosen()
