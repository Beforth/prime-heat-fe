import { keepPreviousData, useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { call, type Paged } from './api'
import { Button } from './components/ui/button'
import { dayPlus } from './components/ui/format'
import { ArrowDownIcon, ArrowUpIcon, BookmarkIcon, ColumnsIcon, InboxIcon, SearchIcon, SortIcon, XIcon } from './components/ui/icons'
import { Input } from './components/ui/input'
import { Pagination } from './components/ui/pagination'
import { Popover, PopoverContent, PopoverTrigger } from './components/ui/popover'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './components/ui/table'
import { useKept } from './frame'
import { cn } from './lib/utils'
import { NumberInput } from './number-input'
import { PrintList, Printing } from './print-list'
import { Boxed, Choice, Note, link, n, today, useBoxed, useDesk, useProjects, useVendors } from './parts'

/** One column. `sort` is the server's name for it. `value` is what a list held in the browser sorts by. An `off` column shows only when someone asks for it. `total` is the money that may be added up at the foot of the paper. */
export interface Col<T> { head: string; cell: (row: T) => React.ReactNode; sort?: string; value?: (row: T) => string | number; end?: boolean; off?: boolean; total?: (row: T) => number }
/** The views of a list, such as Late or Paid. They stand above it as tabs with a count. A third word marks a view that needs attention. */
export interface Views { name: string; label: string; options: readonly (readonly [string, string, 'alert'?])[] }
export type Filter = 'dates' | 'vendor' | 'project' | Views
interface State { page: number; sort: string; words: string; f: Record<string, string> }

const START: State = { page: 1, sort: '', words: '', f: {} }
/** Where each list was left, so that Back returns to the same page and filters. */
const kept = new Map<string, State>()
/** The row opened last in each list. The arrow keys start there after Back. */
const openedRow = new Map<string, number>()
export const forgetLists = () => kept.clear()
/** Opens a list already narrowed, for a figure that counts just those rows. */
export const showList = (id: string, f: Record<string, string>) => { kept.set(id, { ...START, f }) }

const SIZES = ['10', '25', '50', '100'].map((s) => [s, s] as const)
const readSize = () => { const size = localStorage.getItem('rows-per-page') ?? ''; return SIZES.some(([s]) => s === size) ? Number(size) : 25 }
export function useSize() {
  const [size, set] = React.useState(readSize)
  return [size, (value: number) => { localStorage.setItem('rows-per-page', String(value)); set(value) }] as const
}

/** Which rows are on screen, how many there are, and the way to the others. */
export function Pager({ page, size, total, onPage, onSize }: { page: number; size: number; total: number; onPage: (page: number) => void; onSize: (size: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size))
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[13px] text-muted-foreground">
      <span className="tabular-nums" aria-live="polite">{total ? <>Showing <b className="font-semibold text-foreground">{n((page - 1) * size + 1)} to {n(Math.min(total, page * size))}</b> of <b className="font-semibold text-foreground">{n(total)}</b></> : 'No rows'}</span>
      <span className="flex flex-wrap items-center gap-x-6 gap-y-2"><label className="flex items-center gap-2 whitespace-nowrap">Rows per page <span className="w-18"><Choice value={String(size)} onChange={(v) => onSize(Number(v))} options={SIZES} /></span></label>
        <Pagination page={page} pageCount={pages} onPageChange={onPage} /></span>
    </div>
  )
}

/** A list and all that belongs to it is one card: tabs, filters, table and page buttons. A long one shrinks to the screen and its table scrolls, so the headings and the page buttons stay in view. */
export const card = (long: boolean) => cn('flex flex-col overflow-hidden rounded-lg border bg-card shadow-(--elev-1)', long ? 'min-h-96 @max-2xl/page:min-h-0 @max-2xl/page:shrink-0' : 'shrink-0')
export const frame = 'min-h-0 overflow-auto @max-2xl/page:max-h-[60dvh] [scrollbar-width:thin] [&_:is(th,td):first-child]:ps-4 [&_:is(th,td):last-child]:pe-4'
/** Inside a Part the first column lines up with the Part's title. */
export const boxedFrame = 'overflow-auto [scrollbar-width:thin] [&_:is(th,td):first-child]:ps-4 [&_:is(th,td):last-child]:pe-4 [&_th]:bg-card'
export const headCell = 'h-8 sticky top-0 z-10 bg-secondary px-2.5 text-[12px] normal-case tracking-normal'

/** Two lines in one cell: what it is, and its code. */
export const Two = ({ title, note, className }: { title: React.ReactNode; note?: React.ReactNode; className?: string }) => (
  <span className={cn('block max-w-60 min-w-36', className)}><span className="block truncate font-medium" title={typeof title === 'string' ? title : undefined}>{title}</span>{note && <span className="block truncate text-xs text-muted-foreground">{note}</span>}</span>
)
/** Two facts of equal weight in one cell, such as a date and who entered it. */
export const Pair = ({ top, note, end }: { top: React.ReactNode; note?: React.ReactNode; end?: boolean }) => <span className="block">{top}{note && <span className={cn('block max-w-44 truncate text-xs font-normal text-muted-foreground', end && 'ms-auto')}>{note}</span>}</span>
/** A document with several materials shows one per line, in step across its columns. */
export function Lines<L extends { id: number }>({ of, show, count }: { of: L[]; show: (line: L) => React.ReactNode; count?: boolean }) {
  const most = React.useContext(Printing) ? of.length : 3
  return <span className={cn('grid', count && 'min-w-44')}>{of.slice(0, most).map((l) => <span key={l.id} className={count ? 'max-w-60 truncate' : undefined}>{show(l)}</span>)}{of.length > most && <span className="text-xs text-muted-foreground">{count ? `and ${of.length - 3} more` : ' '}</span>}</span>
}
export const Dash = () => <span className="text-muted-foreground/60">-</span>

/** Every list in the app. Give it a `path` and the server searches, sorts and pages it. Give it `rows` and the browser does. */
export function Listing<T extends { id: number }>({ id, path, rows: given, cols, find, look, keep, filters = [], open, action, empty, onData, bare, pick }: {
  /** Rows that can be ticked, and what is done with all of them together. */
  pick?: { can: (row: T) => boolean; label: (count: number) => string; go: (ids: number[]) => void }
  bare?: boolean // no page buttons, for a few rows inside another page
  id: string; path?: string; rows?: T[]; cols: Col<T>[]; find?: string; look?: (row: T) => string; keep?: (row: T, f: Record<string, string>) => boolean
  filters?: Filter[]; open?: (row: T) => string | undefined; action?: (row: T) => React.ReactNode; empty: string; onData?: (data: Paged<T> | undefined) => React.ReactNode
}) {
  const [state, setState] = React.useState<State>(() => kept.get(id) ?? START), [size, setSize] = useSize()
  const set = (part: Partial<State>) => { const next = { ...state, page: 1, ...part }; kept.set(id, next); setState(next) }
  const { user } = useDesk(), mine = `${user.id}-${id.split(':')[0]}`, [chosen, setChosen] = useKept<Record<string, boolean>>(`columns-${mine}`, {}), shown = cols.filter((c, i) => i === 0 || (chosen[c.head] ?? !c.off)), [ticked, setTicked] = React.useState<number[]>([])
  const boxed = useBoxed(), { sort, words, f } = state, q = React.useDeferredValue(words.trim()), field = sort.replace('-', '')
  const query = new URLSearchParams(Object.entries({ ...f, when: '', q, sort, page: String(state.page), size: String(size) }).filter(([, v]) => v)).toString()
  const list = useQuery({ queryKey: [path, 'list', query], queryFn: () => call<Paged<T>>('GET', `${path}${path!.includes('?') ? '&' : '?'}${query}`), enabled: !!path, placeholderData: keepPreviousData })
  const views = filters.find((x) => typeof x === 'object'), boxes = filters.filter((x) => typeof x === 'string'), view = views ? (f[views.name] ?? '') : ''
  const local = React.useMemo<(Paged<T> & { every: T[] }) | undefined>(() => {
    if (!given) return undefined
    const parts = q.toLowerCase().split(/\s+/).filter(Boolean), by = cols.find((c) => c.head === field)?.value
    const found = given.filter((r) => parts.every((w) => look!(r).toLowerCase().includes(w))), all = found.filter((r) => keep?.(r, f) ?? true)
    const counts = views && { all: found.length, ...Object.fromEntries(views.options.map(([v]) => [v, found.filter((r) => keep!(r, { ...f, [views.name]: v })).length])) }
    if (by) all.sort((a, b) => { const x = by(a), y = by(b); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true })) * (sort.startsWith('-') ? -1 : 1) })
    const page = Math.min(state.page, Math.max(1, Math.ceil(all.length / size)))
    return { rows: all.slice((page - 1) * size, page * size), total: all.length, page, size, counts, every: all }
  }, [given, views, q, cols, field, keep, f, sort, state.page, size, look])
  const data = given ? local : list.data, narrowed = !!q || Object.entries(f).some(([k, v]) => v && k !== views?.name)
  const box = React.useRef<HTMLDivElement>(null), turn = (page: number) => { set({ page }); box.current?.scrollTo({ top: 0 }) }
  const go = (row: T) => (e: React.MouseEvent) => { const to = open?.(row); if (to) openedRow.set(id, row.id); if (to && !(e.target as Element).closest('a,button,input,label,[role=dialog]') && !getSelection()?.toString()) location.hash = to }

  // One row can be reached with Tab. The arrows move from there, Enter opens, Page Up and Page Down turn the page.
  const start = data?.rows.some((r) => r.id === openedRow.get(id)) ? openedRow.get(id) : data?.rows[0]?.id, turned = React.useRef(false), toRow = () => box.current?.querySelector<HTMLElement>('tr[tabindex="0"]')?.focus()
  React.useEffect(() => { if (turned.current && !list.isPlaceholderData) { turned.current = false; toRow() } }, [data?.page, list.isPlaceholderData])
  const tick = (ids: number[], on: boolean) => setTicked(on ? [...new Set([...ticked, ...ids])] : ticked.filter((x) => !ids.includes(x))), here = pick && data ? data.rows.filter(pick.can).map((x) => x.id) : []
  const move = (e: React.KeyboardEvent<HTMLElement>) => {
    const row = e.target as HTMLElement
    if (row.tagName !== 'TR' || !data || e.ctrlKey || e.metaKey || e.altKey) return
    const all = [...row.parentElement!.children] as HTMLElement[], at = all.indexOf(row), to = ({ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 } as Record<string, number>)[e.key], page = data.page + ({ PageDown: 1, PageUp: -1 }[e.key] ?? 0)
    if (to != null) { e.preventDefault(); if (to < 0) row.closest('section, main')?.querySelector<HTMLElement>('input[type=search]')?.focus(); else all[to]?.focus() }
    else if (e.key === 'Enter') { const where = open?.(data.rows[at]!); if (where) { openedRow.set(id, data.rows[at]!.id); location.hash = where } }
    else if (e.key === ' ' && pick?.can(data.rows[at]!)) { e.preventDefault(); tick([data.rows[at]!.id], !ticked.includes(data.rows[at]!.id)) }
    else if (e.key.startsWith('Page') && !bare) { e.preventDefault(); if (page >= 1 && page <= Math.ceil(data.total / data.size)) { openedRow.delete(id); turned.current = true; turn(page) } }
  }
  /** Every row of the list as it is narrowed now, not only the page on the screen. */
  const everything = async (most: number) => {
    if (local) return { rows: local.every.slice(0, most), total: local.total }
    const rows: T[] = [], ask = new URLSearchParams(query)
    for (let page = 1, total = 1; rows.length < Math.min(total, most); page++) {
      ask.set('page', String(page)); ask.set('size', '500')
      const got = await call<Paged<T>>('GET', `${path}${path!.includes('?') ? '&' : '?'}${ask}`)
      rows.push(...got.rows); total = got.total
      if (!got.rows.length || rows.length >= total) return { rows: rows.slice(0, most), total }
    }
    return { rows: rows.slice(0, most), total: data!.total }
  }
  const print = !!data?.total && <PrintList cols={shown} load={everything} f={f} search={q} views={views as Views | undefined} boxed={boxed} />
  const tools = !!find || boxes.length > 0, extra = onData?.(data), clear = () => set({ words: '', f: view ? { [views!.name]: view } : {} })
  return (
    <div className={boxed ? '-m-4 flex flex-col' : card((data?.rows.length ?? 9) > 8)}><Boxed value={true}>
      {boxed && print}
      {views && <div role="group" aria-label="Show" className="flex shrink-0 gap-1 overflow-x-auto border-b px-2 [scrollbar-width:none]">{([['', views.label], ...views.options] as Views['options']).map(([v, label, alert]) => { const on = v === view, count = data?.counts?.[v || 'all']; return (
        <button key={v} type="button" aria-pressed={on} onClick={() => set({ f: { ...f, [views.name]: v } })} className={cn('relative flex h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-[13px] whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', on ? 'font-semibold text-accent-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary' : 'text-muted-foreground hover:text-foreground')}>{label}
          {count != null && <span className={cn('min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold tabular-nums', alert && count ? 'bg-destructive/12 text-destructive' : on ? 'bg-accent' : 'bg-secondary')}>{n(count)}</span>}</button>
      ) })}</div>}
      {(tools || extra) && <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
        {find && <div className="w-full @2xl/page:w-[19rem]"><Input type="search" aria-label={find} placeholder={find} leftIcon={<SearchIcon />} value={words} onChange={(e) => set({ words: e.target.value })} onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); toRow() } }} /></div>}
        {boxes.map((x) => <FilterBox key={x} filter={x} f={f} onChange={(part) => set({ f: { ...f, ...part } })} />)}
        {(narrowed || words) && <Button variant="ghost" onClick={clear}>Clear</Button>}
        {!boxed && !bare && <span className="flex items-center gap-1"><SavedFilters name={mine} now={state} apply={(to) => set({ ...to, page: 1 })} /><ColumnChoice cols={cols} shown={shown} chosen={chosen} onChange={setChosen} />{print}</span>}
        {ticked.length > 0 ? <span className="ms-auto flex items-center gap-2"><Button variant="ghost" onClick={() => setTicked([])}>Untick</Button><Button onClick={() => pick!.go(ticked)}>{pick!.label(ticked.length)}</Button></span> : extra && <div className="ms-auto">{extra}</div>}
      </div>}
      {!given && list.isError ? <div className="p-4"><Note tone="danger">{list.error.message}</Note></div> : !data ? <div role="status" aria-label="Loading" className="grid gap-3 p-4">{[1, 2, 3, 4, 5].map((k) => <span key={k} className="h-8 animate-pulse rounded-lg bg-secondary" />)}</div>
        : data.total === 0 ? <div className="grid justify-items-center gap-3 px-4 py-10 text-center text-[13px] text-muted-foreground"><span className="grid size-11 place-items-center rounded-full bg-secondary [&_svg]:size-5">{narrowed ? <SearchIcon /> : <InboxIcon />}</span><p className="max-w-md">{narrowed ? 'Nothing matches this search.' : view ? `Nothing under "${views!.options.find(([v]) => v === view)?.[1]}".` : empty}</p>{narrowed && <Button variant="outline" size="sm" onClick={clear}>Clear search and filters</Button>}</div> : <>
          <div ref={box} className={cn(boxed ? boxedFrame : frame, 'transition-opacity', list.isPlaceholderData && 'opacity-60')}>
            <Table wrapperClassName="overflow-visible">
              <TableHeader><TableRow className="hover:bg-transparent">{shown.map((c, i) => {
                const key = c.sort ?? (given && c.value ? c.head : ''), on = !!key && field === key, down = sort.startsWith('-')
                return <TableHead key={c.head} scope="col" aria-sort={on ? (down ? 'descending' : 'ascending') : undefined} className={cn(headCell, c.end && 'text-end', i === 0 && 'start-0 z-20')}>
                  {pick && i === 0 && <input type="checkbox" aria-label="Tick every row of this page" disabled={!here.length} checked={here.length > 0 && here.every((x) => ticked.includes(x))} onChange={(e) => tick(here, e.target.checked)} className="me-2.5 size-3.5 align-[-2px] accent-(--primary) disabled:opacity-40" />}
                  {key ? <button type="button" onClick={() => set({ sort: !on ? key : down ? '' : `-${key}` })} className={cn('inline-flex items-center gap-1 rounded font-medium outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-3', on && 'text-foreground')}>{c.head}{on ? (down ? <ArrowDownIcon /> : <ArrowUpIcon />) : <SortIcon className="opacity-40" />}</button> : c.head}</TableHead>
              })}{action && <TableHead className={headCell}><span className="sr-only">Actions</span></TableHead>}</TableRow></TableHeader>
              <TableBody onKeyDown={move}>{data.rows.map((r) => { const to = open?.(r), acts = action?.(r); return (
                <TableRow key={r.id} onClick={go(r)} tabIndex={r.id === start ? 0 : -1} className={cn('group scroll-mt-9 outline-none hover:bg-muted focus-visible:bg-accent', to && 'cursor-pointer')}>
                  {shown.map((c, i) => <TableCell key={c.head} className={cn('whitespace-nowrap px-2.5 py-1.5 align-top', c.end && 'text-end tabular-nums', i === 0 && 'sticky start-0 bg-card group-hover:bg-muted group-focus-visible:bg-accent group-focus-visible:shadow-[inset_3px_0_0_var(--primary)]')}>{pick && i === 0 && <input type="checkbox" tabIndex={-1} aria-label="Tick this row" disabled={!pick.can(r)} checked={ticked.includes(r.id)} onChange={(e) => tick([r.id], e.target.checked)} className="me-2.5 size-3.5 align-[-2px] accent-(--primary) disabled:invisible" />}{i === 0 && to ? <a href={`#${to}`} tabIndex={-1} className={cn(link, pick && 'inline-block align-top')}>{c.cell(r)}</a> : c.cell(r)}</TableCell>)}
                  {action && <TableCell className={cn('whitespace-nowrap px-3 py-1 text-end align-top', acts && 'sticky end-0 bg-card group-hover:bg-muted group-focus-visible:bg-accent')}>{acts}</TableCell>}
                </TableRow>
              ) })}</TableBody>
            </Table>
          </div>
          {!bare && !(boxed && data.total <= 10) && <div className="shrink-0 border-t px-4 py-2"><Pager page={data.page} size={size} total={data.total} onPage={turn} onSize={(v) => { setSize(v); turn(1) }} /></div>}</>}
    </Boxed></div>
  )
}

interface Saved { name: string; sort: string; words: string; f: Record<string, string> }
/** A search and its filters under a name. Each person has their own, kept in this browser. */
function SavedFilters({ name, now, apply }: { name: string; now: State; apply: (to: Omit<Saved, 'name'>) => void }) {
  const [saved, save] = useKept<Saved[]>(`filters-${name}`, []), [open, setOpen] = React.useState(false), [title, setTitle] = React.useState(''), some = !!now.words || !!now.sort || Object.values(now.f).some(Boolean)
  // Last 7 days means the last 7 days from the day it is used, not from the day it was saved.
  const use = (x: Saved) => { setOpen(false); apply({ sort: x.sort, words: x.words, f: x.f.when && x.f.when !== 'own' ? { ...x.f, ...period(x.f.when) } : x.f }) }
  const add = (e: React.FormEvent) => { e.preventDefault(); const called = title.trim(); if (!called) return; save([...saved.filter((x) => x.name !== called), { name: called, sort: now.sort, words: now.words, f: now.f }]); setTitle('') }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Button variant="ghost" title="Saved filters" aria-label="Saved filters"><BookmarkIcon /><span className="hidden @4xl/page:inline">Saved filters</span></Button></PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0">
        <p className="border-b px-3 py-2 text-sm font-semibold">Saved filters</p>
        {saved.length > 0 && <ul className="max-h-64 overflow-y-auto p-1">{saved.map((x) => <li key={x.name} className="flex items-center"><button type="button" onClick={() => use(x)} className="min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-start text-[13px] outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring">{x.name}</button><Button variant="ghost" size="icon-sm" aria-label={`Remove ${x.name}`} onClick={() => save(saved.filter((y) => y !== x))}><XIcon /></Button></li>)}</ul>}
        {some ? <form onSubmit={add} className={cn('flex gap-2 p-3', saved.length > 0 && 'border-t')}><Input aria-label="Name for this filter" placeholder="Name for this filter" maxLength={40} value={title} onChange={(e) => setTitle(e.target.value)} /><Button type="submit" disabled={!title.trim()}>Save</Button></form>
          : saved.length === 0 && <p className="p-3 text-[13px] text-muted-foreground">Set a search, tab or filter first. Then give it a name here and use it again with one click.</p>}
      </PopoverContent>
    </Popover>
  )
}
function ColumnChoice<T>({ cols, shown, chosen, onChange }: { cols: Col<T>[]; shown: Col<T>[]; chosen: Record<string, boolean>; onChange: (to: Record<string, boolean>) => void }) {
  return (
    <Popover>
      <PopoverTrigger asChild><Button variant="ghost" title="Columns" aria-label="Columns"><ColumnsIcon /><span className="hidden @4xl/page:inline">Columns</span></Button></PopoverTrigger>
      <PopoverContent align="start" className="w-60 p-0">
        <p className="border-b px-3 py-2 text-sm font-semibold">Columns</p>
        <div className="max-h-[50vh] overflow-y-auto p-1">{cols.slice(1).map((c) => <label key={c.head} className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] hover:bg-secondary"><input type="checkbox" checked={shown.includes(c)} onChange={(e) => onChange({ ...chosen, [c.head]: e.target.checked })} className="size-4 accent-(--primary)" />{c.head}</label>)}</div>
        {Object.keys(chosen).length > 0 && <div className="border-t p-1"><Button variant="ghost" size="sm" className="w-full" onClick={() => onChange({})}>Back to the usual columns</Button></div>}
      </PopoverContent>
    </Popover>
  )
}

const WHEN = [['', 'Any date'], ['today', 'Today'], ['week', 'Last 7 days'], ['month', 'This month'], ['last', 'Last month'], ['own', 'Choose dates']] as const
/** The first and last day of a period in words. */
function period(when: string) {
  const now = today(), first = `${now.slice(0, 8)}01`, before = dayPlus(first, -1)
  return when === 'today' ? { start: now, end: now } : when === 'week' ? { start: dayPlus(now, -6), end: now } : when === 'last' ? { start: `${before.slice(0, 8)}01`, end: before } : when ? { start: first, end: now } : { start: '', end: '' }
}
const picked = '[&>select]:border-primary [&>select]:bg-accent [&>select]:font-medium [&>select]:text-accent-foreground', half = 'w-[calc(50%-0.25rem)]'

export function FilterBox({ filter, f, onChange }: { filter: 'dates' | 'vendor' | 'project'; f: Record<string, string>; onChange: (part: Record<string, string>) => void }) {
  const vendors = useVendors(filter === 'vendor').data ?? [], projects = useProjects(filter === 'project').data ?? []
  if (filter === 'dates') return <>
    <div className={cn(half, '@2xl/page:w-[9.5rem]', f.when && picked)}><Choice label="Date" value={f.when ?? ''} onChange={(when) => onChange({ when, ...(when === 'own' && f.start ? {} : period(when)) })} options={WHEN} /></div>
    {f.when === 'own' && (['start', 'end'] as const).map((k) => <label key={k} className="flex items-center gap-2 text-[13px] text-muted-foreground">{k === 'start' ? 'From' : 'To'}<Input type="date" className="w-[9.5rem]" value={f[k] ?? ''} min={k === 'end' ? f.start : undefined} onChange={(e) => onChange({ [k]: e.target.value })} /></label>)}
  </>
  const [label, options] = filter === 'vendor' ? ['All vendors', vendors.map((v) => [String(v.id), v.name] as const)] as const : ['All projects', projects.map((p) => [String(p.id), p.code] as const)] as const
  return <div className={cn(half, '@2xl/page:w-[11.5rem]', f[filter] && picked)}><Choice label={label} value={f[filter] ?? ''} onChange={(v) => onChange({ [filter]: v })} options={[['', label], ...options]} /></div>
}

// ---------------------------------------------------------------- tables to type into

/** `wide` columns are left out on a phone, where the fields matter more. */
export interface Head { label: React.ReactNode; end?: boolean; wide?: boolean }
export const wide = 'hidden @2xl/page:table-cell'
export const EntryTable = ({ heads, children }: { heads: Head[]; children: React.ReactNode }) => (
  <div className={cn(boxedFrame, '-m-4')}><Table wrapperClassName="overflow-visible">
    <TableHeader><TableRow className="hover:bg-transparent">{heads.map((h, i) => <TableHead key={i} scope="col" className={cn(headCell, h.end && 'text-end', h.wide && wide)}>{h.label}</TableHead>)}</TableRow></TableHeader>
    <TableBody>{children}</TableBody>
  </Table></div>
)
export const EntryCell = ({ end, wide: broad, className, ...cell }: React.ComponentProps<'td'> & { end?: boolean; wide?: boolean }) => <TableCell className={cn('px-2.5 py-1.5', end && 'text-end whitespace-nowrap tabular-nums', broad && wide, className)} {...cell} />
/** The material of a row. On a phone its name may take several lines, so that the fields stay on the screen. */
export const EntryItem = ({ title, note, small }: { title: React.ReactNode; note: React.ReactNode; small?: React.ReactNode }) => (
  <span className="block w-26 whitespace-normal @2xl/page:w-auto @2xl/page:whitespace-nowrap"><span className="block font-medium">{title}</span><span className="block text-xs text-muted-foreground">{note}</span>{small && <span className="block text-xs text-muted-foreground @2xl/page:hidden">{small}</span>}</span>
)
/** A number in a table, with its unit behind it and what is wrong with it below. */
export const EntryNumber = ({ label, unit, error, note, className, ...input }: React.ComponentProps<typeof NumberInput> & { label: string; unit?: string; error?: string; note?: React.ReactNode }) => (
  <span className="inline-grid justify-items-end gap-1"><span className="flex items-center gap-2"><NumberInput aria-label={label} aria-invalid={error ? true : undefined} className={cn('w-20 text-end tabular-nums @2xl/page:w-28', className)} {...input} />{unit && <span className="hidden w-8 text-start text-xs text-muted-foreground @2xl/page:block">{unit}</span>}</span>
    {error && <span className="max-w-24 text-end text-xs font-medium @2xl/page:max-w-44 whitespace-normal text-destructive">{error}</span>}{note && !error && <span className="text-xs text-muted-foreground">{note}</span>}</span>
)
