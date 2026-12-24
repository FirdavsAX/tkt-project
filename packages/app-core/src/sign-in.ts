import type { SignInResult } from '@exam-prep/contracts/identity'
import type { Language } from '@exam-prep/ui/i18n'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'
import { ApiError } from './api'
import type { IdentitySession } from './identity-session'
import { useSession, useStartSession } from './session'

type DeviceLimit = Extract<SignInResult, { status: 'device_limit' }>

export type SignInStep =
  /** Nothing has started: show the sign-in button. */
  | { name: 'ready' }
  | { name: 'working' }
  | { name: 'signed_in' }
  /** Another device is in use. `resume` continues here. */
  | { name: 'paused' }
  | { name: 'device_limit'; list: DeviceLimit; replacing: boolean; error: string | null }
  /** Only staff may enter, and this is a student. */
  | { name: 'refused' }
  /** Telegram did not confirm the sign-in, so it has to start again. */
  | { name: 'invalid' }
  | { name: 'failed'; retry: () => void }

type SignInOptions = {
  session: IdentitySession
  /** Launch data of a Mini App. With it, signing in needs no click. */
  initData?: string | null
  staffOnly?: boolean
  openPage?: (url: string) => void
}

const returnPathKey = 'sign-in-return-path'

type From = { pathname: string; search: string; hash: string }

/** The page that sent the user here. */
export function useReturnPath(): string {
  const { state } = useLocation()
  const from: From | undefined = state?.from
  // An address that starts with two slashes would lead to another site.
  return from ? `${from.pathname.replace(/^\/+/, '/')}${from.search}${from.hash}` : '/'
}

/** Everything a sign-in screen does. The screen only draws `step`. */
export function useSignIn({
  session,
  initData = null,
  staffOnly = false,
  openPage = (url) => window.location.assign(url),
}: SignInOptions) {
  const { i18n } = useTranslation()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const { data: user, isError, refetch } = useSession()
  const startSession = useStartSession()
  const [step, setStep] = useState<SignInStep>({ name: 'ready' })
  const started = useRef(false)

  // The address and the page's memory are lost on the way to Telegram and back.
  const [answer] = useState(() => readAnswer(search))
  const cameFrom = useReturnPath()
  const [returnTo] = useState(() => (answer ? readReturnPath() : cameFrom))

  async function attempt(work: () => Promise<void>) {
    setStep({ name: 'working' })
    try {
      await work()
    } catch (error) {
      const invalid = error instanceof ApiError && error.code === 'sign_in_invalid'
      setStep(invalid ? { name: 'invalid' } : { name: 'failed', retry: () => void attempt(work) })
    }
  }

  async function enter() {
    const { data, error } = await startSession()
    if (!data) throw error ?? new Error('The new session did not open')
    setStep({ name: 'ready' })
  }

  async function finish(result: SignInResult) {
    if (result.status === 'device_limit') {
      // Only students have a device limit.
      if (staffOnly) setStep({ name: 'refused' })
      else setStep({ name: 'device_limit', list: result, replacing: false, error: null })
      return
    }
    if (staffOnly && result.user.roles.every((role) => role === 'student')) {
      // The server refuses a student everywhere in Studio, so a failure here opens nothing.
      await session.signOut().catch(() => {})
      setStep({ name: 'refused' })
      return
    }
    await attempt(enter)
  }

  const language = () => i18n.language as Language
  const signIn = () =>
    void attempt(async () => {
      if (initData) return finish(await session.signInWithInitData(initData, language()))
      writeReturnPath(returnTo)
      openPage(await session.startWebSignIn(`${window.location.origin}${pathname}`))
    })

  const begin = useEffectEvent(() => {
    if (started.current) return
    started.current = true
    if (answer) {
      // The code works once, so a reload must not send it again.
      void navigate(pathname, { replace: true })
      void attempt(async () => finish(await session.finishWebSignIn(answer, language())))
    } else if (initData && !session.isPaused() && !session.isSignedOut()) signIn()
  })
  const signedOut = user === null
  useEffect(() => {
    if (signedOut) begin()
  }, [signedOut])

  // "Back" from Telegram may bring this page back exactly as it was left.
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) setStep({ name: 'ready' })
    }
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [])

  function currentStep(): SignInStep {
    if (user) return { name: 'signed_in' }
    if (step.name !== 'ready') return step
    if (user === undefined) {
      return isError ? { name: 'failed', retry: () => void refetch() } : { name: 'working' }
    }
    return session.isPaused() ? { name: 'paused' } : step
  }

  return {
    step: currentStep(),
    returnTo,
    signIn,
    resume: () =>
      void attempt(async () => {
        if (await session.resume()) await enter()
        else setStep({ name: 'ready' })
      }),
    async replaceDevice(deviceId: string) {
      if (step.name !== 'device_limit' || step.replacing) return
      setStep({ ...step, replacing: true, error: null })
      try {
        await finish(await session.replaceDevice(step.list.ticket, deviceId))
      } catch (error) {
        const code = error instanceof ApiError ? error.code : 'unknown'
        if (code === 'sign_in_invalid') setStep({ name: 'invalid' })
        else setStep({ ...step, replacing: false, error: code })
      }
    },
  }
}

/** What Telegram adds to the address it returns to. */
function readAnswer(search: string) {
  const params = new URLSearchParams(search)
  const code = params.get('code')
  const state = params.get('state')
  return code && state ? { code, state } : null
}

function readReturnPath() {
  try {
    return sessionStorage.getItem(returnPathKey) ?? '/'
  } catch {
    return '/'
  }
}

function writeReturnPath(path: string) {
  try {
    sessionStorage.setItem(returnPathKey, path)
  } catch {
    // The home page opens instead.
  }
}
