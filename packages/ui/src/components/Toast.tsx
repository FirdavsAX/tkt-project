import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from './Button'
import { Icon } from './Icon'
import type { Tone } from './Notice'

const visibleMs = 6000

type Toast = { id: number; text: string; tone: Tone }
type ShowToast = (text: string, tone?: Tone) => void

const ToastContext = createContext<ShowToast | null>(null)

/** Shows a short result of an action. Inside an open dialog use `Notice`, the dialog covers toasts. */
export function useToast(): ShowToast {
  const show = useContext(ToastContext)
  if (!show) throw new Error('useToast needs a ToastProvider above it')
  return show
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(0)

  const show = useCallback<ShowToast>((text, tone = 'success') => {
    const id = nextId.current++
    setToasts((current) => [...current, { id, text, tone }])
  }, [])
  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  return (
    <ToastContext value={show}>
      {children}
      <div className="ui-toasts" role="status">
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext>
  )
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  const { t } = useTranslation('ui')
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  // A failure stays until the person closes it. Hover and focus give more time to read the rest.
  const stays = toast.tone === 'danger' || hovered || focused

  useEffect(() => {
    if (stays) return
    const timer = setTimeout(() => onDismiss(toast.id), visibleMs)
    return () => clearTimeout(timer)
  }, [stays, toast.id, onDismiss])

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: hover and focus only pause the timer
    <div
      className="ui-notice ui-toast"
      data-tone={toast.tone}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <Icon name={toast.tone} />
      <div className="ui-notice-content">{toast.text}</div>
      <IconButton icon="close" label={t('close')} onClick={() => onDismiss(toast.id)} />
    </div>
  )
}
