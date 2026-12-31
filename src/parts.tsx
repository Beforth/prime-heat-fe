import { type UseQueryResult } from '@tanstack/react-query'
import * as React from 'react'

import { ApiError, may, useApi, type Item, type Next, type Project, type Stock, type User, type Vendor } from './api'
import { Button } from './components/ui/button'
import { Combobox } from './components/ui/combobox'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './components/ui/dialog'
import { formatCurrency, formatDay } from './components/ui/format'
import { CheckIcon } from './components/ui/icons'
import { Input, Textarea } from './components/ui/input'
import { Kbd } from './components/ui/kbd'
import { Field } from './components/ui/label'
import { toast } from './components/ui/toast'
import { useUnsaved } from './guard'
import { cn } from './lib/utils'
import { NumberInput } from './number-input'
import { TitleEnd } from './print-list'

// The look of a page, its parts and its rows comes from the befui office-desk screen.

export interface Nav { go: (id: string) => void }
/** `finish` opens the record a form has just made, in place of the form. */
/** The open record or form, for the path at the top. A record is also kept in the list of records opened lately. */
export interface Crumb { label: string; note?: string }
/** `hints` is off when this person has hidden the explanations under the page titles. */
export interface DeskState { user: User; finish: (to: string) => void; open: (page: Crumb | undefined, record: boolean) => void; hints: boolean }
export const DeskContext = React.createContext<DeskState>(null!)
export const useDesk = () => React.useContext(DeskContext)
export const n = (value: number) => value.toLocaleString('en-IN', { maximumFractionDigits: 3 })
export const money = (value: number) => formatCurrency(value, { decimals: 0 })
export const brief = (value: number) => formatCurrency(Math.round(value), { compact: true })
export const when = (at: string) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
export { formatDay }

export const link = 'rounded font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring'
export const row = 'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-start outline-none transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring'

/** The views of a menu entry. They stand in the place of the page title, which would only repeat the open one. */
export const Tabs = React.createContext<React.ReactNode>(null)

/** `fill` is for a page that is one table: it takes the height of the window, and the table scrolls inside it.
 *  `note` explains the page and can be hidden. `facts` belong to the record and always show. `record` is its number or name. */
export function Page({ title, note, facts, record, act, fill, children }: { title: string; note?: React.ReactNode; facts?: React.ReactNode; record?: string; act?: React.ReactNode; fill?: boolean; children?: React.ReactNode }) {
  const tabs = React.useContext(Tabs), desk = React.useContext(DeskContext) as DeskState | null, under = facts ?? (desk?.hints !== false && note), open = desk?.open
  React.useEffect(() => { open?.({ label: record ?? title, note: record ? title : undefined }, !!record); return () => open?.(undefined, false) }, [open, record, title])
  return (
    <div className={fill ? 'flex min-h-0 flex-1 flex-col gap-3 p-4 @2xl/page:px-6 @2xl/page:py-4' : 'grid grid-cols-1 gap-4 p-4 @2xl/page:px-6 @2xl/page:py-4'}>
      <header className="flex shrink-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h1 className={tabs ? 'sr-only' : 'text-xl font-semibold tracking-tight'}>{title}</h1>{tabs}{under && <p className={cn(tabs ? 'mt-2' : 'mt-1', 'text-[13px] text-muted-foreground')}>{under}</p>}</div>
        {act && <div className="flex flex-wrap gap-2">{act}</div>}
      </header>
      <Tabs value={null}>{children}</Tabs>
    </div>
  )
}
/** True inside a Part. A table, a list of facts or an empty message then drops its own frame: one border, never a box in a box. */
export const Boxed = React.createContext(false)
export const useBoxed = () => React.useContext(Boxed)
/** One subject on a page, in its own box with a title bar, so that it is clear where it starts and ends. */
export function Part({ title, more, children }: { title: string; more?: React.ReactNode; children: React.ReactNode }) {
  const [end, setEnd] = React.useState<HTMLElement | null>(null)
  return (
    <section aria-label={title} className="min-w-0 overflow-hidden rounded-lg border bg-card shadow-(--elev-1)">
      <div className="flex items-center justify-between gap-3 border-b bg-secondary px-4 py-2"><h2 className="text-sm font-semibold tracking-tight">{title}</h2><span className="flex items-center gap-2 text-xs text-muted-foreground">{more}<span ref={setEnd} className="empty:hidden" /></span></div>
      <div className="p-4 [&>ul:only-child]:-my-2"><Boxed value={true}><TitleEnd value={end}>{children}</TitleEnd></Boxed></div>
    </section>
  )
}
/** A page with its main work on the left and what belongs to it on the right. On a small screen the right side goes below. With `follow` it stays in view while the left side scrolls. */
export const Columns = ({ side, follow, children }: { side: React.ReactNode; follow?: boolean; children: React.ReactNode }) => (
  <div className="grid grid-cols-1 items-start gap-4 @4xl/page:grid-cols-[minmax(0,1fr)_18rem] @7xl/page:grid-cols-[minmax(0,1fr)_24rem]"><div className="grid min-w-0 grid-cols-1 gap-4">{children}</div><div className={cn('grid min-w-0 grid-cols-1 gap-4', follow && '@4xl/page:sticky @4xl/page:top-4')}>{side}</div></div>
)
export const None = ({ children }: { children: React.ReactNode }) => <p className={cn('px-4 py-6 text-center text-[13px] text-muted-foreground', !useBoxed() && 'rounded-lg border bg-card')}>{children}</p>
export const Note = ({ tone = 'warning', children }: { tone?: 'warning' | 'success' | 'danger' | 'plain'; children: React.ReactNode }) => (
  <div className={cn('rounded-lg px-4 py-3 text-[13px]', { warning: 'bg-warning/12', success: 'bg-success/10', danger: 'bg-destructive/10', plain: useBoxed() ? 'bg-secondary' : 'border bg-card' }[tone])}>{children}</div>
)
export const Facts = ({ rows }: { rows: [string, React.ReactNode][] }) => (
  <dl className={cn('divide-y text-sm', useBoxed() ? '-m-4' : 'overflow-hidden rounded-lg border bg-card')}>
    {rows.map(([label, value]) => <div key={label} className="flex justify-between gap-4 px-4 py-2 text-[13px]"><dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 text-end font-medium break-words">{value || 'Not recorded'}</dd></div>)}
  </dl>
)
export const Row = ({ onClick, title, note, end, endNote, tone, badge }: {
  onClick?: () => void; title: React.ReactNode; note?: React.ReactNode; end?: React.ReactNode; endNote?: React.ReactNode; tone?: string; badge?: React.ReactNode
}) => {
  const body = (
    <>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{title}</span>{note && <span className="block truncate text-xs text-muted-foreground">{note}</span>}</span>
      {badge && <span className="hidden shrink-0 @lg/page:block">{badge}</span>}
      {(end != null || endNote) && <span className="min-w-24 shrink-0 text-end"><span className="block text-sm font-semibold tabular-nums">{end}</span><span className={cn('block text-xs', tone ?? 'text-muted-foreground')}>{endNote}</span></span>}
    </>
  )
  return <li>{onClick ? <button type="button" onClick={onClick} className={row}>{body}</button> : <div className={cn(row, 'hover:bg-transparent')}>{body}</div>}</li>
}
/** One thing to do: what it is, and a button that says what happens. */
export const Todo = ({ title, note, verb, onClick, tone, strong }: { title: React.ReactNode; note?: React.ReactNode; verb: string; onClick: () => void; tone?: string; strong?: boolean }) => (
  <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-3 py-3 first:border-0">
    {tone && <span aria-hidden className={cn('size-2 shrink-0 rounded-full', tone)} />}
    <span className="min-w-0 flex-1 basis-56"><span className="block text-sm font-medium">{title}</span>{note && <span className="block text-xs text-muted-foreground">{note}</span>}</span>
    <Button size="sm" variant={strong ? 'primary' : 'outline'} className="min-w-28" onClick={onClick}>{verb}</Button>
  </li>
)
export const Bar = ({ done, tone = 'bg-primary' }: { done: number; tone?: string }) => (
  <span aria-hidden className="block h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/10"><span className={cn('block h-full rounded-full transition-[width] duration-(--dur-medium)', tone)} style={{ width: `${Math.min(100, Math.max(0, done * 100))}%` }} /></span>
)

const STAGES = ['Asked', 'Ordered', 'Inward', 'Quality', 'Outward']
/** Where this material is on its way, and the one thing to do next. */
export function Journey({ next, here, nav }: { next?: Next | null; here: string; nav: Nav }) {
  const { user } = useDesk()
  if (!next) return null
  const mine = next.need !== '' && may(user, next.need), done = next.stage >= STAGES.length
  return (
    <section aria-label="What happens next" className="rounded-lg border bg-card shadow-(--elev-1)">
      <ol className="flex px-4 pt-4 pb-3">{STAGES.map((name, i) => { const past = i < next.stage, now = i === next.stage; return (
        <li key={name} aria-current={now ? 'step' : undefined} className="relative flex flex-1 flex-col items-center gap-1.5 text-center">
          {i > 0 && <span aria-hidden className={cn('absolute end-1/2 top-3 h-0.5 w-full', i <= next.stage ? 'bg-success' : 'bg-border')} />}
          <span className={cn('relative z-10 grid size-6.5 place-items-center rounded-full text-xs font-semibold', past ? 'bg-success text-background' : now ? 'bg-primary text-primary-foreground ring-4 ring-primary/20' : 'bg-secondary text-muted-foreground')}>{past ? <CheckIcon aria-label="Done" className="size-3.5" /> : i + 1}</span>
          <span className={cn('text-[13px]', now ? 'font-semibold' : 'text-muted-foreground')}>{name}</span>
        </li>
      ) })}</ol>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-2.5">
        <p className="min-w-0 flex-1 basis-64 text-sm"><span className="font-semibold">{done ? '' : 'Next: '}</span>{next.text}{!done && !mine && ` The ${next.need.endsWith('ward') ? 'Store' : next.need === 'check_quality' ? 'Quality' : 'Purchase'} team does this step.`}</p>
        {mine && next.link !== here && <Button onClick={() => nav.go(next.link)}>{next.label}</Button>}
      </div>
    </section>
  )
}

/** Free and reserved make up usable stock. The rest is here or coming, but cannot be used. Each word is explained where it stands. */
export function StockBar({ stock, uom }: { stock: Stock; uom: string }) {
  const parts: [string, string, number, string][] = [
    ['Free', 'Anyone can use it', Math.max(0, stock.available), 'bg-primary'], ['Reserved', 'Kept for a project', stock.reserved, 'bg-primary/35'], ['Waiting for quality', 'Here, not usable yet', stock.pending, 'bg-warning/60'],
    ['Rejected', 'Failed the quality check', stock.rejected, 'bg-destructive/60'], ['On order', 'Not here yet', stock.on_order, 'bg-foreground/15'],
  ]
  const all = Math.max(1, sum(parts.map((p) => p[2])))
  return (
    <div>
      <div aria-hidden className="flex h-8 gap-0.5 overflow-hidden rounded-lg bg-foreground/6">{parts.filter((p) => p[2] > 0).map(([label, , value, tone]) => <span key={label} className={cn('transition-[width] duration-(--dur-medium)', tone)} style={{ width: `${(value / all) * 100}%` }} />)}</div>
      <dl className="mt-3 grid grid-cols-2 gap-4 @2xl/page:grid-cols-5">{parts.map(([label, means, value, tone]) => <div key={label}><dt className="flex items-center gap-2 text-[13px] font-medium"><span aria-hidden className={cn('size-2.5 shrink-0 rounded-sm', tone)} />{label}</dt><dd className="mt-0.5 text-lg font-semibold tabular-nums">{n(value)} {uom}</dd><dd className="text-xs text-muted-foreground">{means}</dd></div>)}</dl>
    </div>
  )
}

export function Load<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => React.ReactNode }) {
  const tabs = React.useContext(Tabs)
  if (query.data !== undefined) return <>{children(query.data)}</>
  if (query.isError) return <Tabs value={null}><Page title="This page did not load" facts={query.error.message} act={<Button variant="outline" onClick={() => void query.refetch()}>Try again</Button>} /></Tabs>
  return <div role="status" aria-label="Loading" className="grid gap-4 p-4 @2xl/page:px-6">{tabs}{[48, 100, 100, 80].map((w, i) => <span key={i} className="h-8 animate-pulse rounded-lg bg-foreground/8" style={{ width: `${w}%` }} />)}</div>
}

// ---------------------------------------------------------------- forms

export const useItems = () => useApi<Item[]>('items/')
export const useProjects = (on = true) => useApi<Project[]>('projects/', on)
export const useVendors = (on = true) => useApi<Vendor[]>('vendors/', on)

export function ItemPicker({ value, onChange, id, 'aria-invalid': invalid, placeholder = 'Pick an item', onPicked = toNext }: { placeholder?: string; onPicked?: (field: HTMLElement) => void; 'aria-invalid'?: boolean; value: string; onChange: (id: string) => void; id?: string }) {
  const items = useItems().data ?? []
  return <Combobox onPicked={onPicked} id={id} invalid={invalid} value={value} onValueChange={(v) => onChange(v ?? '')} placeholder={placeholder} searchPlaceholder="Code or description" emptyText="No such item"
    options={items.filter((i) => i.active).map((i) => ({ value: String(i.id), label: i.description, description: `${i.code}, ${n(i.available)} ${i.uom} free` }))} />
}
export function ProjectPicker({ value, onChange, id, general, 'aria-invalid': invalid }: { 'aria-invalid'?: boolean; value: string; onChange: (id: string) => void; id?: string; general?: boolean }) {
  const projects = useProjects().data ?? []
  return <Combobox onPicked={toNext} id={id} invalid={invalid} value={value} onValueChange={(v) => onChange(v ?? '')} placeholder="Pick a project" searchPlaceholder="Project code or name" emptyText="No such project"
    options={[...(general ? [{ value: 'general', label: 'General stock', description: 'Not for one project' }] : []), ...projects.filter((p) => p.active).map((p) => ({ value: String(p.id), label: p.code, description: p.name }))]} />
}
export function VendorPicker({ value, onChange, id, 'aria-invalid': invalid }: { 'aria-invalid'?: boolean; value: string; onChange: (id: string) => void; id?: string }) {
  const vendors = useVendors().data ?? []
  return <Combobox onPicked={toNext} id={id} invalid={invalid} value={value} onValueChange={(v) => onChange(v ?? '')} placeholder="Pick a vendor" searchPlaceholder="Vendor name" emptyText="No such vendor"
    options={vendors.filter((v) => v.active).map((v) => ({ value: String(v.id), label: v.name, description: v.credit_days != null ? `${v.credit_days} days credit` : undefined }))} />
}
export function Choice({ value, onChange, options, id, label }: { label?: string; value: string; onChange: (v: string) => void; options: readonly (readonly [string, string])[]; id?: string }) {
  return <select id={id} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-(--control-h) w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">{options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select>
}
export const Tick = ({ checked, onChange, children }: { checked: boolean; onChange: (on: boolean) => void; children: React.ReactNode }) => (
  <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 shrink-0 accent-(--primary)" />{children}</label>
)

/** Everything a form needs to save. `values` is all that was typed and `missing` names each field that is not right yet, with what to do about it.
 *  `shown` are the fields that can carry a message of the server themselves.
 *  After the first try the messages stand beside the fields and go away as each one is corrected. Unsaved work is not left without a question. */
export function useSave(values: unknown, missing: Record<string, string> = {}, shown: string[] = []) {
  const now = JSON.stringify(values), form = React.useRef<HTMLFormElement>(null)
  const [start, setStart] = React.useState(now), [tries, setTries] = React.useState(0), [busy, setBusy] = React.useState(false), [refused, setRefused] = React.useState<{ at: string; message: string; fields: Record<string, string> }>()
  const told = refused?.at === now ? refused : undefined, bad: Record<string, string | undefined> = { ...told?.fields, ...(tries ? missing : {}) }, dirty = now !== start
  const beside = Object.keys(told?.fields ?? {}), wrong = Object.keys(bad).length
  useUnsaved(dirty)
  React.useEffect(() => { if (tries) form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus() }, [tries, refused])
  const save = async (work: () => Promise<unknown>) => {
    if (busy) return
    setTries((k) => k + 1)
    if (Object.keys(missing).length) return
    setBusy(true)
    try { await work(); setStart(now); setTries(0) } catch (e) { setRefused({ at: now, message: (e as Error).message, fields: (e as ApiError).fields ?? {} }) }
    setBusy(false)
  }
  return { form, busy, dirty, bad, save, error: told && !(beside.length && beside.every((name) => shown.includes(name))) ? told.message : wrong ? `Not saved. ${wrong === 1 ? 'One field needs' : `${wrong} fields need`} your attention.` : '' }
}

/** The fields of a form in the order of typing. What is marked data-skip is reached with Tab or the mouse only. */
const fieldsOf = (form: HTMLElement) => [...form.querySelectorAll<HTMLElement>('input, select, textarea, button[role=combobox], button[type=submit]')].filter((x) => !x.matches(':disabled, [data-skip]') && x.offsetParent)
export function toField(field?: HTMLElement | null) {
  field?.focus()
  if (field instanceof HTMLInputElement && field.type !== 'checkbox') field.select()
}
/** Goes on to the field after this one. */
export function toNext(field: HTMLElement) { const form = field.closest('form'); if (!form) return field.focus(); const all = fieldsOf(form); toField(all[all.indexOf(field) + 1] ?? field) }
/** Enter goes to the next field and at the end to the Save button, so a half-filled form is never saved by accident.
 *  In a table the arrows go up and down a column. They never change a number: a quantity must not move without being typed. */
function typing(e: React.KeyboardEvent<HTMLFormElement>) {
  const field = e.target as HTMLElement
  if (e.ctrlKey || e.metaKey || e.altKey || !e.currentTarget.contains(field)) return
  if (e.key === 'Enter' && field.matches('input:not([type=file]), select, button[role=combobox][data-filled]')) { e.preventDefault(); toNext(field) }
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && field.matches('input[data-number]')) {
    e.preventDefault()
    const cell = field.closest('td')
    for (let row = cell?.parentElement; row;) {
      row = (e.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling) as HTMLElement | null
      const same = (row as HTMLTableRowElement | null)?.cells[cell!.cellIndex]?.querySelector<HTMLElement>('input[data-number]')
      if (same) { toField(same); break }
    }
  }
}
/** Every form in the app. Ctrl + S saves it from any field. With `start` the first field is ready to type in when the page opens. */
export const Form = ({ of, onSave, start, className, children }: { of: ReturnType<typeof useSave>; start?: boolean; onSave: () => Promise<unknown>; className?: string; children: React.ReactNode }) => {
  const box = of.form
  React.useEffect(() => { if (start && matchMedia('(min-width: 1024px)').matches && box.current) toField(fieldsOf(box.current)[0]) }, [start, box])
  return <form ref={box} noValidate onKeyDown={typing} onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); void of.save(onSave) }} className={className}>{children}</form>
}
export const SaveBar = ({ of, danger, className, children }: { of: ReturnType<typeof useSave>; danger?: boolean; className?: string; children: React.ReactNode }) => (
  <div className={cn('grid gap-3', className)}>
    {of.error && <p role="alert" className="text-sm font-medium text-destructive">{of.error}</p>}
    <span className="flex items-center gap-3"><Button type="submit" loading={of.busy} variant={danger ? 'destructive' : 'primary'}>{children}</Button><span className="hidden items-center gap-1.5 text-xs text-muted-foreground lg:flex">or <Kbd className="w-auto">Ctrl S</Kbd></span></span>
  </div>
)
/** The last line of a form that is a whole page. It stays in view while the page scrolls, and `sum` is what the form comes to. */
export const PageBar = ({ of, sum, children }: { of: ReturnType<typeof useSave>; sum?: React.ReactNode; children: React.ReactNode }) => (
  <div className="sticky bottom-3 z-20 after:absolute after:inset-x-0 after:top-[calc(100%+1px)] after:h-3 after:bg-ground flex flex-wrap items-center justify-end gap-x-3 gap-y-2 rounded-lg border bg-card px-4 py-2.5 shadow-(--elev-2)">
    <span className="me-auto min-w-0 text-sm">{of.error ? <span role="alert" className="font-medium text-destructive">{of.error}</span> : sum}</span>
    <span className="hidden items-center gap-1.5 text-xs text-muted-foreground lg:flex"><Kbd className="w-auto">Ctrl S</Kbd> saves</span>
    <Button type="button" data-skip variant="outline" onClick={() => (history.length > 1 ? history.back() : (location.hash = 'home'))}>Cancel</Button><Button type="submit" loading={of.busy}>{children}</Button>
  </div>
)

export type Values = Record<string, string | boolean | File[]>
export interface FieldSpec {
  name: string; label: string; type?: 'text' | 'qty' | 'money' | 'date' | 'area' | 'check' | 'password' | 'email' | 'item' | 'project' | 'choice' | 'files' | 'ratio'
  with?: string // the second value of a ratio
  bare?: boolean // optional, but without the word
  hint?: string; optional?: boolean; options?: readonly (readonly [string, string])[]; show?: (v: Values) => boolean
  check?: (v: Values) => string | false // what is wrong with the value, if anything
}

/** One form for every simple entry: the fields, what the system knows about them, and one button. */
export function SmartForm({ fields, initial = {}, button, onSubmit, aside, danger, onDirty, start, title }: {
  start?: boolean; title?: string
  onDirty?: (dirty: boolean) => void
  fields: FieldSpec[]; initial?: Values; button: string; danger?: boolean; onSubmit: (values: Values) => Promise<unknown>; aside?: (values: Values) => React.ReactNode
}) {
  const [values, setValues] = React.useState<Values>(() => Object.fromEntries(fields.flatMap((f) => [[f.name, initial[f.name] ?? (f.type === 'check' ? false : f.type === 'files' ? [] : f.type === 'choice' ? f.options![0]![0] : f.type === 'ratio' ? '1' : '')], ...(f.with ? [[f.with, initial[f.with] ?? '']] : [])])))
  const shown = fields.filter((f) => f.show?.(values) ?? true)
  const missing = Object.fromEntries(shown.flatMap((f) => { const wrong = !f.optional && values[f.name] === '' ? (['item', 'project'].includes(f.type!) ? `Pick a${f.type === 'item' ? 'n item' : ' project'}.` : f.type === 'choice' ? 'Pick one.' : 'Fill this in.') : f.check?.(values); return wrong ? [[f.name, wrong]] : [] }))
  const it = useSave(values, missing, shown.map((f) => f.name)), { dirty } = it, say = React.useEffectEvent((on: boolean) => onDirty?.(on))
  React.useEffect(() => say(dirty), [dirty])
  const control = (f: FieldSpec) => {
    const value = values[f.name] as string, set = (v: string | boolean | File[]) => setValues((old) => ({ ...old, [f.name]: v }))
    if (f.type === 'item') return <ItemPicker value={value} onChange={set} />
    if (f.type === 'project') return <ProjectPicker value={value} onChange={set} />
    if (f.type === 'ratio') return <span className="flex items-center gap-2 text-[13px]"><NumberInput aria-label={`${f.label}, ${values.buy_uom as string}`} value={value} onValue={set} onClick={(e) => e.currentTarget.select()} className="text-end" /><span className="whitespace-nowrap">{values.buy_uom as string} =</span><NumberInput aria-label={`${f.label}, ${values.uom as string}`} value={values[f.with!] as string} onValue={(v) => setValues((old) => ({ ...old, [f.with!]: v }))} className="text-end" /><span className="whitespace-nowrap">{(values.uom as string) || 'unit'}</span></span>
    if (f.type === 'choice') return <Choice value={value} onChange={set} options={f.options!} />
    if (f.type === 'area') return <Textarea rows={2} value={value} onChange={(e) => set(e.target.value)} />
    if (f.type === 'files') return <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => set([...(e.target.files ?? [])])} className="text-sm file:me-3 file:h-(--control-h) file:rounded-md file:border file:border-solid file:border-input file:bg-transparent file:px-3 file:font-medium" />
    // A click selects the number that is there, so typing replaces it. The browser clears a selection just after the click, so this waits for that.
    if (f.type === 'qty' || f.type === 'money') return <NumberInput places={f.type === 'money' ? 2 : 3} value={value} onValue={set} onClick={(e) => { const box = e.currentTarget; setTimeout(() => box.select()) }} />
    return <Input type={f.type ?? 'text'} autoComplete={f.type === 'password' ? 'new-password' : 'off'} value={value} onChange={(e) => set(e.target.value)} />
  }
  const inside = (
    <>
      {shown.map((f) => f.type === 'check'
        ? <Tick key={f.name} checked={!!values[f.name]} onChange={(on) => setValues((old) => ({ ...old, [f.name]: on }))}>{f.label}</Tick>
        : <Field key={f.name} label={f.optional && !f.bare ? `${f.label} (optional)` : f.label} hint={f.hint} error={it.bad[f.name]}>{control(f)}</Field>)}
      {aside && <div className="empty:hidden @4xl/page:col-span-2">{aside(values)}</div>}
      {!start && <SaveBar of={it} danger={danger} className="@4xl/page:col-span-2">{button}</SaveBar>}
    </>
  )
  const values_ = () => onSubmit(Object.fromEntries(shown.flatMap((f) => [f.name, ...(f.with ? [f.with] : [])].map((k) => [k, values[k]!])))), grid = 'grid items-start gap-4 @4xl/page:grid-cols-2'
  // With `start` the form is a page of its own, otherwise it stands in a window or a box.
  return start ? <Form of={it} start onSave={values_} className="grid gap-4"><Part title={title ?? 'Details'}><div className={grid}>{inside}</div></Part><PageBar of={it}>{button}</PageBar></Form>
    : <Form of={it} onSave={values_} className={grid}>{inside}</Form>
}

/** Asked before typed work is lost. */
export const AskLeave = ({ open, onStay, onLeave }: { open: boolean; onStay: () => void; onLeave: () => void }) => (
  <Dialog open={open} onOpenChange={(on) => !on && onStay()}><DialogContent className="max-w-sm">
    <DialogTitle>Leave without saving?</DialogTitle><DialogDescription>What you typed here is not saved yet. It will be lost.</DialogDescription>
    <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={onLeave}>Leave, do not save</Button><Button autoFocus onClick={onStay}>Keep editing</Button></div>
  </DialogContent></Dialog>
)

/** A button that opens a SmartForm. */
export function FormButton({ label, icon, title, note, done, variant = 'outline', size, onSubmit, ...form }: Omit<React.ComponentProps<typeof SmartForm>, 'button'> & {
  label: string; icon?: React.ReactNode; title: string; note?: string; done?: string; variant?: 'outline' | 'primary' | 'ghost' | 'destructive'; size?: 'sm'; button?: string
}) {
  const [open, setOpen] = React.useState(false), [asking, setAsking] = React.useState(false), dirty = React.useRef(false)
  return (
    <>
      <Button type="button" variant={variant} size={size} onClick={() => setOpen(true)}>{icon}{label}</Button>
      <Dialog open={open} onOpenChange={(on) => (!on && dirty.current ? setAsking(true) : setOpen(on))}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto" aria-describedby={note ? undefined : ''}>
          <DialogTitle>{title}</DialogTitle>
          {note && <DialogDescription>{note}</DialogDescription>}
          <SmartForm {...form} onDirty={(on) => { dirty.current = on }} button={form.button ?? label} onSubmit={async (v) => { await onSubmit(v); setOpen(false); if (done) toast.success(done) }} />
        </DialogContent>
      </Dialog>
      <AskLeave open={asking} onStay={() => setAsking(false)} onLeave={() => { setAsking(false); dirty.current = false; setOpen(false) }} />
    </>
  )
}
export const reason: FieldSpec[] = [{ name: 'reason', label: 'Reason', type: 'area' }]
