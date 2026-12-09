import { useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { useId } from 'react'
import type { FlagChoice } from '../../domain/entities/tenant'
import { APP_ID } from '../../shared/constants/app'

const CHOICES: readonly FlagChoice[] = ['inherit', 'on', 'off']

interface Props {
  label: string
  value: FlagChoice
  disabled?: boolean
  onChange: (value: FlagChoice) => void
}

/** Plan default / On / Off, as radios: the state is the text and the checked radio, never colour alone. */
export default function TriStateToggle({ label, value, disabled, onChange }: Props) {
  const t = useT(APP_ID)
  const name = useId()
  return (
    <fieldset className="flex flex-wrap items-center gap-4" disabled={disabled}>
      <legend className="font-medium">{label}</legend>
      {CHOICES.map((c) => (
        <label key={c} className="flex items-center gap-1">
          <input type="radio" className="radio radio-sm" name={name} checked={value === c} onChange={() => onChange(c)} />
          {t(`flags.choice.${c}`)}
        </label>
      ))}
    </fieldset>
  )
}
