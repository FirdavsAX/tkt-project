import { type ComponentProps, type ReactNode, useId } from 'react'
import { Icon } from './Icon'

type FieldProps = {
  label: string
  hint?: string | undefined
  error?: string | undefined
}

type ControlProps = {
  id: string
  className: string
  'aria-invalid': true | undefined
  'aria-describedby': string | undefined
}

function Field({
  label,
  hint,
  error,
  required,
  children,
}: FieldProps & { required: boolean | undefined; children: (control: ControlProps) => ReactNode }) {
  const id = useId()
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')
  return (
    <div className="ui-field">
      <label className="ui-field-label" htmlFor={id}>
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </label>
      {hint && (
        <p className="ui-field-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {children({
        id,
        className: 'ui-input',
        'aria-invalid': error ? true : undefined,
        'aria-describedby': describedBy || undefined,
      })}
      {error && <FieldError id={`${id}-error`} text={error} />}
    </div>
  )
}

function FieldError({ id, text }: { id: string; text: string }) {
  return (
    <p className="ui-field-error" id={id}>
      <Icon name="danger" />
      {text}
    </p>
  )
}

type Native<Tag extends 'input' | 'textarea' | 'select'> = Omit<
  ComponentProps<Tag>,
  'id' | 'className'
>

export function TextField({ label, hint, error, ...props }: FieldProps & Native<'input'>) {
  return (
    <Field label={label} hint={hint} error={error} required={props.required}>
      {(control) => <input {...props} {...control} />}
    </Field>
  )
}

export function TextAreaField({ label, hint, error, ...props }: FieldProps & Native<'textarea'>) {
  return (
    <Field label={label} hint={hint} error={error} required={props.required}>
      {(control) => <textarea {...props} {...control} />}
    </Field>
  )
}

export function SelectField({ label, hint, error, ...props }: FieldProps & Native<'select'>) {
  return (
    <Field label={label} hint={hint} error={error} required={props.required}>
      {(control) => (
        <span className="ui-select">
          <select {...props} {...control} />
        </span>
      )}
    </Field>
  )
}

export function CheckboxField({
  label,
  error,
  ...props
}: Omit<FieldProps, 'hint'> & Omit<Native<'input'>, 'type'>) {
  const id = useId()
  return (
    <div className="ui-field">
      <label className="ui-checkbox">
        <input
          {...props}
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? id : undefined}
        />
        {label}
      </label>
      {error && <FieldError id={id} text={error} />}
    </div>
  )
}
