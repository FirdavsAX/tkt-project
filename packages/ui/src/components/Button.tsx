import type { ComponentProps } from 'react'
import { Icon, type IconName } from './Icon'

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger'

/** Gives a router link the look of a button. */
export function buttonClass(variant: ButtonVariant = 'secondary') {
  return `ui-button ui-button-${variant}`
}

type ButtonProps = Omit<ComponentProps<'button'>, 'className'> & {
  variant?: ButtonVariant
  /** Blocks repeated clicks but keeps keyboard focus on the button. */
  loading?: boolean
}

export function Button({
  variant = 'secondary',
  loading = false,
  type = 'button',
  onClick,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={buttonClass(variant)}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={(event) => {
        // Also stops a second form submit, because Enter in a field clicks the submit button.
        if (loading) event.preventDefault()
        else onClick?.(event)
      }}
    >
      {loading && <span className="ui-spinner" aria-hidden="true" />}
      {children}
    </button>
  )
}

type IconButtonProps = Omit<ComponentProps<'button'>, 'className' | 'children' | 'aria-label'> & {
  icon: IconName
  label: string
}

export function IconButton({ icon, label, type = 'button', ...props }: IconButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={`${buttonClass('quiet')} ui-button-icon`}
      aria-label={label}
    >
      <Icon name={icon} />
    </button>
  )
}
