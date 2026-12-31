import { keepPreviousData, useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { call, type Desk } from './api'
import logo from './assets/logo.webp'
import { Button } from './components/ui/button'
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './components/ui/command'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './components/ui/dropdown-menu'
import { BellIcon, ChevronDownIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, PlusIcon, SearchIcon } from './components/ui/icons'
import { Kbd } from './components/ui/kbd'
import { Popover, PopoverContent, PopoverTrigger } from './components/ui/popover'
import type { ShortcutGroup } from './components/ui/shortcuts-dialog'
import { cn } from './lib/utils'
import { n, type Crumb, type Nav } from './parts'

// What stands around every page: the menu, the search, the alerts and the quick actions.

export const Logo = ({ className }: { className?: string }) => <img src={logo} alt="Prime Heat" width={800} height={218} className={cn('h-10 w-auto shrink-0 dark:brightness-150', className)} />

/** One page in the menu. `views` are the tabs inside it, and `also` are pages that belong to it but are opened from it. */
export interface Leaf { id: string; label: string; icon: React.ReactNode; views?: [string, string][]; also?: string[]; count?: (d: Desk) => number }
export type Entry = Leaf | { label: string; items: Leaf[] }
export const leaves = (menu: Entry[]) => menu.flatMap((e) => ('items' in e ? e.items : [e]))

/** A choice this browser remembers, such as a folded menu. */
export function useKept<T>(name: string, start: T) {
  const [value, set] = React.useState<T>(() => { try { return JSON.parse(localStorage.getItem(name)!) ?? start } catch { return start } })
  return [value, (next: T) => { localStorage.setItem(name, JSON.stringify(next)); set(next) }] as const
}

// ---------------------------------------------------------------- menu

const ring = 'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset'
const Count = ({ of, dot }: { of: number; dot?: boolean }) => (dot ? <span aria-label={`${of} waiting`} className="absolute end-1.5 top-1.5 size-2 rounded-full bg-warning" />
  : <span aria-label={`${of} waiting`} className="min-w-5 rounded-full bg-warning/15 px-1.5 text-center text-[11px] leading-5 font-semibold tabular-nums">{n(of)}</span>)

export function Menu({ menu, here, desk, rail }: { menu: Entry[]; here?: Leaf; desk?: Desk; rail?: boolean }) {
  const [folded, fold] = useKept<string[]>('menu-folded', ['Settings'])
  const line = (m: Leaf) => { const on = m === here, count = desk && m.count?.(desk); return (
    <a key={m.id} href={`#${m.id}`} title={rail ? m.label : undefined} aria-label={rail ? m.label : undefined} aria-current={on ? 'page' : undefined} className={cn('relative flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[0.875rem] transition-colors [&_svg]:size-4.5 [&_svg]:shrink-0', ring, rail && 'justify-center', on ? 'bg-accent font-semibold text-accent-foreground' : 'text-foreground/85 hover:bg-secondary')}>
      {m.icon}{!rail && <span className="flex-1 truncate">{m.label}</span>}{!!count && <Count of={count} dot={rail} />}</a>
  ) }
  return <nav aria-label="Main menu" className="grid gap-px">{menu.map((e, i) => {
    // A page on its own after a group stands apart from it.
    if (!('items' in e)) return i > 0 && 'items' in menu[i - 1]! ? <div key={e.id} className={cn('border-t', rail ? 'mt-1 pt-1' : 'mt-1.5 pt-1.5')}>{line(e)}</div> : line(e)
    if (rail) return <div key={e.label} role="group" aria-label={e.label} className="mt-1 grid gap-px border-t pt-1">{e.items.map(line)}</div>
    const shut = folded.includes(e.label), waiting = desk ? e.items.reduce((sum, m) => sum + (m.count?.(desk) ?? 0), 0) : 0
    return (
      <div key={e.label} className="mt-1.5 grid gap-px border-t pt-1">
        <button type="button" aria-expanded={!shut} onClick={() => fold(shut ? folded.filter((x) => x !== e.label) : [...folded, e.label])} className={cn('flex h-8 items-center gap-2 rounded-md px-2.5 text-start text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground [&_svg]:size-3.5', ring, shut && here && e.items.includes(here) && 'text-accent-foreground')}>
          <span className="flex-1">{e.label}</span>{shut && waiting > 0 && <Count of={waiting} />}<ChevronDownIcon className={cn('transition-transform', shut && '-rotate-90')} /></button>
        {!shut && e.items.map(line)}
      </div>
    )
  })}</nav>
}

export const Sidebar = ({ rail, onRail, ...menu }: React.ComponentProps<typeof Menu> & { onRail: (on: boolean) => void }) => (
  <aside className={cn('my-3 ms-3 hidden shrink-0 flex-col rounded-lg border bg-card shadow-(--elev-1) lg:flex', rail ? 'w-14' : 'w-60')}>
    {!rail && <Logo className="mx-4 mt-3 mb-1 h-9 self-start" />}
    <div className="min-h-0 flex-1 overflow-y-auto p-2 [scrollbar-width:thin]"><Menu {...menu} rail={rail} /></div>
    <div className="border-t p-2"><button type="button" onClick={() => onRail(!rail)} aria-label={rail ? 'Show the full menu' : undefined} title={rail ? 'Show the full menu' : undefined} className={cn('flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground [&_svg]:size-4', ring, rail && 'justify-center')}>{rail ? <PanelLeftOpenIcon /> : <><PanelLeftCloseIcon />Make the menu small</>}</button></div>
  </aside>
)

// ---------------------------------------------------------------- search

const ACTIONS: [string, string][] = [['new:indent', 'Buy material'], ['new:order', 'Make an order'], ['new:inward', 'New inward'], ['new:issue', 'New outward'], ['new:return', 'Return from a project'], ['new:count', 'Count an item'], ['new:user', 'New user'], ['new:group', 'New permission group']]
export interface Recent extends Crumb { at: string }
interface Hit { kind: string; link: string; label: string; note: string }
interface Row { to: string; label: string; note?: string }

/** Finds any record, page or action by a few words. Ctrl + K opens it from anywhere. */
export function Search({ menu, allowed, nav, recent }: { menu: Entry[]; allowed: (page: string) => boolean; nav: Nav; recent: Recent[] }) {
  const [open, setOpen] = React.useState(false), [words, setWords] = React.useState(''), q = React.useDeferredValue(words.trim())
  React.useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((on) => !on) } }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  const asked = open && q.length > 1, found = useQuery({ queryKey: ['search/', q], queryFn: () => call<Hit[]>('GET', `search/?q=${encodeURIComponent(q)}`), enabled: asked, placeholderData: keepPreviousData })
  const show = (on: boolean) => { setOpen(on); setWords('') }, go = (to: string) => { show(false); nav.go(to) }
  // Records come from the server. Pages and actions are matched here, by whole pieces of a word, so that what is typed is what is found.
  const parts = q.toLowerCase().split(/\s+/), fits = (r: Row) => parts.every((w) => `${r.label} ${r.note ?? ''}`.toLowerCase().includes(w))
  const hits = asked ? found.data ?? [] : [], kinds = [...new Set(hits.map((h) => h.kind))]
  const groups: [string, Row[]][] = [
    ...kinds.map((kind): [string, Row[]] => [kind, hits.filter((h) => h.kind === kind).map((h) => ({ to: h.link, label: h.label, note: h.note }))]),
    ['Opened lately', q ? [] : recent.map((r) => ({ to: r.at, label: r.label, note: r.note }))],
    ['Do', ACTIONS.filter(([id]) => allowed(id)).map(([to, label]) => ({ to, label })).filter(fits)],
    ['Go to', menu.flatMap((e): Row[] => ('items' in e ? e.items.map((m) => ({ to: m.id, label: m.label, note: e.label })) : [{ to: e.id, label: e.label }])).filter(fits)],
  ]
  const first = groups.flatMap(([name, rows]) => rows.map((r) => name + r.to))[0] ?? '', [moved, setMoved] = React.useState({ words: '', first: '', to: '' })
  // The first row is the chosen one until someone moves with the arrows, also when records arrive a moment later.
  const chosen = moved.words === words && moved.first === first ? moved.to : first
  return (
    <>
      <button type="button" onClick={() => show(true)} aria-label="Search" aria-keyshortcuts="Control+K" className={cn('flex h-(--control-h) items-center gap-2 rounded-md border border-input bg-background px-2.5 text-[13px] text-muted-foreground transition-colors hover:border-muted-foreground/50 md:w-64 [&_svg]:size-4', ring)}><SearchIcon /><span className="hidden flex-1 text-start md:block">Search anything</span><Kbd className="hidden w-auto md:inline-flex">Ctrl K</Kbd></button>
      <CommandDialog open={open} onOpenChange={show} label="Search" shouldFilter={false} value={chosen} onValueChange={(to) => setMoved({ words, first, to })}>
        <CommandInput value={words} onValueChange={setWords} placeholder="Item, order, GRN, vendor, page or action" />
        <CommandList className="max-h-[min(26rem,60vh)]">
          <CommandEmpty>{asked && found.isFetching ? 'Searching' : found.isError ? found.error.message : q.length === 1 ? 'Type one more letter.' : 'Nothing found.'}</CommandEmpty>
          {groups.map(([name, rows]) => rows.length > 0 && <CommandGroup key={name} heading={name}>{rows.map((r) => <CommandItem key={r.to} value={name + r.to} onSelect={() => go(r.to)}><span className="min-w-0 truncate font-medium">{r.label}</span>{r.note && <span className="ms-auto max-w-[55%] truncate ps-4 text-xs text-muted-foreground">{r.note}</span>}</CommandItem>)}</CommandGroup>)}
        </CommandList>
      </CommandDialog>
    </>
  )
}

// ---------------------------------------------------------------- quick actions and alerts

export function QuickNew({ allowed, nav, open, onOpen }: { allowed: (page: string) => boolean; nav: Nav; open: boolean; onOpen: (open: boolean) => void }) {
  const mine = ACTIONS.filter(([id]) => allowed(id))
  return mine.length > 0 && (
    <DropdownMenu open={open} onOpenChange={onOpen}>
      <DropdownMenuTrigger asChild><Button variant="outline" aria-label="New"><PlusIcon /><span className="hidden sm:inline">New</span></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">{mine.map(([id, label]) => <DropdownMenuItem key={id} onSelect={() => nav.go(id)}>{label}</DropdownMenuItem>)}</DropdownMenuContent>
    </DropdownMenu>
  )
}

export function Bell({ alerts, nav }: { alerts: Desk['alerts']; nav: Nav }) {
  const [open, setOpen] = React.useState(false), urgent = alerts.filter((a) => a.level !== 'info')
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Button variant="ghost" size="icon" aria-label={`Alerts, ${urgent.length} need attention`} className="relative"><BellIcon />{urgent.length > 0 && <span className={cn('absolute -end-0.5 -top-0.5 min-w-4 rounded-full px-1 text-center text-[10px] leading-4 font-semibold text-white tabular-nums dark:text-background', urgent.some((a) => a.level === 'danger') ? 'bg-destructive' : 'bg-warning')}>{urgent.length > 99 ? '99+' : urgent.length}</span>}</Button></PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-1.5rem))] p-0">
        <p className="flex items-center justify-between border-b px-4 py-2.5 text-sm font-semibold">Alerts<span className="text-xs font-normal text-muted-foreground">{n(alerts.length)}</span></p>
        {alerts.length ? <ul className="max-h-[60vh] divide-y overflow-y-auto [scrollbar-width:thin]">{alerts.map((a, i) => <li key={i}><button type="button" onClick={() => { setOpen(false); nav.go(a.link) }} className={cn('flex w-full items-start gap-3 px-4 py-2 text-start transition-colors hover:bg-secondary', ring)}>
          <span aria-hidden className={cn('mt-1.5 size-2 shrink-0 rounded-full', { danger: 'bg-destructive', warning: 'bg-warning', info: 'bg-foreground/25' }[a.level])} /><span className="min-w-0"><span className="block text-[13px] font-medium">{a.kind}: {a.title}</span><span className="block text-xs text-muted-foreground">{a.note}</span></span></button></li>)}</ul>
          : <p className="px-4 py-8 text-center text-[13px] text-muted-foreground">Nothing needs attention.</p>}
      </PopoverContent>
    </Popover>
  )
}

// ---------------------------------------------------------------- keys

export const KEYS: ShortcutGroup[] = [
  { title: 'Anywhere', items: [{ keys: ['Ctrl', 'K'], label: 'Search' }, { keys: ['N'], label: 'New entry' }, { keys: ['Ctrl', 'P'], label: 'Print this page' }, { keys: ['Esc'], label: 'Close, or go back' }, { keys: ['?'], label: 'This list' }] },
  { title: 'In a list', items: [{ keys: ['/'], label: 'Search in the list' }, { keys: ['↓', '↑'], label: 'Next or previous row' }, { keys: ['Enter'], label: 'Open the row' }, { keys: ['PgDn', 'PgUp'], label: 'Next or previous page' }, { keys: ['Space'], label: 'Tick the row' }] },
  { title: 'In a form', items: [{ keys: ['Enter'], label: 'Next field' }, { keys: ['↓', '↑'], label: 'Same field, next row' }, { keys: ['Ctrl', 'S'], label: 'Save' }, { keys: ['Esc'], label: 'Leave the field' }] },
]
/** The keys that work on every page. What a dialog, a menu or a list does itself is left to it. */
export function useKeys({ back, onNew }: { back?: () => void; onNew: () => void }) {
  const press = React.useEffectEvent((e: KeyboardEvent) => {
    const at = e.target as HTMLElement, over = [...document.querySelectorAll('[role=dialog], [role=menu]')].at(-1), main = document.querySelector('main')
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') {
      e.preventDefault() // the browser would offer to save the page as a file
      const forms = (over ?? main)?.querySelectorAll('form') ?? [], form = at.closest('form') ?? (forms.length === 1 ? forms[0] : null)
      return (form as HTMLFormElement | null)?.requestSubmit()
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'p') {
      // The paper of this page. The browser would print the screen.
      const print = over ? undefined : [...(main?.querySelectorAll<HTMLElement>('[data-print]') ?? [])].find((x) => x.offsetParent)
      if (print) { e.preventDefault(); print.click() }
      return
    }
    if (e.defaultPrevented || over || e.ctrlKey || e.metaKey || e.altKey) return
    const typing = at.matches('input:not([type=checkbox]), textarea, select')
    if (e.key === 'Escape') return typing ? void ((at as HTMLInputElement).type === 'search' && (at as HTMLInputElement).value ? 0 : at.blur()) : back?.()
    if (typing) return
    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); onNew() }
    else if (e.key === '/') { const search = main?.querySelector<HTMLElement>('input[type=search]'); if (search) { e.preventDefault(); search.focus() } }
    else if (e.key === 'ArrowDown' && (at === document.body || at === main)) { const row = main?.querySelector<HTMLElement>('tr[tabindex="0"]'); if (row) { e.preventDefault(); row.focus() } }
  })
  React.useEffect(() => { addEventListener('keydown', press); return () => removeEventListener('keydown', press) }, [])
}
