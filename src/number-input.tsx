import * as React from 'react'

import { Input } from './components/ui/input'

/** Only the digits and one point, with at most `places` digits after it. */
const clean = (text: string, places: number) => {
  const [whole = '', ...rest] = text.replace(/[^\d.]/g, '').split('.')
  return whole.replace(/^0+(?=\d)/, '') + (rest.length ? `.${rest.join('').slice(0, places)}` : '')
}
/** 100000 as 1,00,000: three digits at the end, then two at a time. */
const grouped = (raw: string) => { const [whole = '', part] = raw.split('.'); return whole.replace(/\B(?=(\d{2})*\d{3}$)/g, ',') + (part == null ? '' : `.${part}`) }

/** Every number that is typed. It shows commas while typing, and `onValue` gets the plain number without them. */
export function NumberInput({ value, onValue, places = 3, ...props }: Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange' | 'type'> & { value: string; onValue: (raw: string) => void; places?: number }) {
  return (
    <Input {...props} type="text" inputMode="decimal" autoComplete="off" data-number value={grouped(clean(value, places))}
      onKeyDown={(e) => {
        // Next to a comma, Backspace and Delete take the digit behind it, not the comma that comes back at once.
        const box = e.currentTarget, at = box.selectionStart!, step = e.key === 'Backspace' ? -1 : e.key === 'Delete' ? 1 : 0
        if (step && at === box.selectionEnd && box.value[step < 0 ? at - 1 : at] === ',') box.setSelectionRange(at + step, at + step)
        props.onKeyDown?.(e)
      }}
      onChange={(e) => {
        // The commas move while typing, so the cursor stays behind the same digit, not at the same place.
        const box = e.target, digits = box.value.slice(0, box.selectionStart!).replace(/[^\d.]/g, '').length, raw = clean(box.value, places), shown = grouped(raw)
        let at = 0
        for (let seen = 0; at < shown.length && seen < digits; at++) if (shown[at] !== ',') seen++
        box.value = shown
        box.setSelectionRange(at, at)
        onValue(raw)
      }} />
  )
}
