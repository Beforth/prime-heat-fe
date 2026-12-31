import { keepPreviousData, useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { call, may, useApi, type Dashboard, type Report, type ReportInfo } from './api'
import { Badge } from './components/ui/badge'
import { Button } from './components/ui/button'
import { plural } from './components/ui/format'
import { ArrowDownIcon, ArrowUpIcon, BarChartIcon, ChevronDownIcon, ChevronRightIcon, DownloadIcon, PrinterIcon, SearchIcon, SortIcon, XIcon } from './components/ui/icons'
import { Input } from './components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from './components/ui/popover'
import { useKept } from './frame'
import { cn } from './lib/utils'
import { FilterBox, Pager, card, frame, headCell, useSize } from './listing'
import { Choice, ItemPicker, Load, None, Page, Part, brief, formatDay, link, money, n, useDesk, type Nav } from './parts'

/** What a report would say now, in one figure. It comes from the home page's figures, so the list stays quick. A report that is only a register has none. */
function headline(key: string, d: Dashboard): { value: string; note: string; alert?: boolean } | undefined {
  const { stock, orders, payments, requests, inward, outward, months } = d
  switch (key) {
    case 'availability': return stock && { value: n(stock.items), note: 'with stock' }
    case 'valuation': return stock?.value != null ? { value: brief(stock.value), note: 'in stock' } : undefined
    case 'slow-moving': return stock?.idle != null ? { value: brief(stock.idle), note: 'stands still' } : undefined
    case 'reorder': return stock && { value: n(stock.low), note: 'to reorder', alert: stock.low > 0 }
    case 'movements': return inward && outward && { value: `${n(inward.today)} in, ${n(outward.today)} out`, note: 'today' }
    case 'consumption': return months?.length ? { value: brief(months.at(-1)!.used), note: 'this month' } : undefined
    case 'requirements': return requests && { value: n(requests.to_buy), note: requests.soon ? `${n(requests.soon)} needed soon` : 'to be ordered', alert: requests.soon > 0 }
    case 'pending-orders': return orders && { value: n(orders.coming), note: orders.late ? `${n(orders.late)} late` : 'still to come', alert: orders.late > 0 }
    case 'vendor-purchases': return orders?.month != null ? { value: brief(orders.month), note: 'this month' } : undefined
    case 'payments': return payments && { value: brief(payments.all), note: payments.late ? `${brief(payments.late)} overdue` : 'to pay', alert: payments.late > 0 }
    case 'grn-register': return inward && { value: n(inward.month), note: 'this month' }
  }
}
/** The groups side by side, so that all reports are in view at once. */
const PLACES = [['Stock'], ['Purchase'], ['Payments', 'Control']]
const lately = (user: number) => `reports-${user}`

export function Reports({ nav }: { nav: Nav }) {
  const { user } = useDesk(), board = useQuery({ queryKey: ['dashboard/'], queryFn: () => call<Dashboard>('GET', 'dashboard/'), refetchInterval: 120_000 }).data, [words, setWords] = React.useState(''), [recent] = useKept<string[]>(lately(user.id), [])
  return <Load query={useApi<ReportInfo[]>('reports/')}>{(list) => {
    const wanted = words.toLowerCase().split(/\s+/).filter(Boolean), found = list.filter((r) => wanted.every((w) => `${r.title} ${r.note} ${r.group}`.toLowerCase().includes(w))), last = recent.map((k) => list.find((r) => r.key === k)).filter((r) => r != null).slice(0, 4)
    const places = PLACES.map((names) => names.filter((g) => found.some((r) => r.group === g))).filter((names) => names.length)
    return (
      <Page title="Reports" note="Each figure is from now. Open a report to filter, group, print it or download it to Excel.">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><div className="w-full @2xl/page:w-80"><Input type="search" aria-label="Find a report" placeholder="Find a report" leftIcon={<SearchIcon />} value={words} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && found[0]) nav.go(`report:${found[0].key}`) }} /></div>
          {last.length > 0 && !words && <p className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-[13px]"><span className="text-muted-foreground">Opened last</span>{last.map((r) => <a key={r.key} href={`#report:${r.key}`} className={link}>{r.title}</a>)}</p>}</div>
        {found.length === 0 ? <None>No report has these words.</None> : <div className="grid grid-cols-1 items-start gap-4 @3xl/page:grid-cols-2 @6xl/page:grid-cols-3">{places.map((names) => <div key={names[0]} className="grid min-w-0 gap-4">{names.map((group) => (
          <Part key={group} title={group}><ul className="-m-4">{found.filter((r) => r.group === group).map((r) => { const now = board && headline(r.key, board); return (
            <li key={r.key} className="border-t first:border-0"><a href={`#report:${r.key}`} className="flex items-center gap-3 px-4 py-2 outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
              <span className="min-w-0 flex-1"><span className="block text-[13px] font-medium">{r.title}</span><span className="block text-xs text-muted-foreground">{r.note}</span></span>
              {now && <span className="shrink-0 text-end"><span className="block text-[13px] font-semibold tabular-nums">{now.value}</span><span className={cn('block text-xs', now.alert ? 'font-medium text-destructive' : 'text-muted-foreground')}>{now.note}</span></span>}<ChevronRightIcon className="size-4 shrink-0 text-muted-foreground/60" /></a></li>) })}</ul></Part>))}</div>)}</div>}
      </Page>
    )
  }}</Load>
}

/** The other reports, one click away. */
function Switch({ list, here }: { list: ReportInfo[]; here: string }) {
  const [open, setOpen] = React.useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><Button variant="outline">Other reports<ChevronDownIcon /></Button></PopoverTrigger>
      <PopoverContent align="end" className="max-h-[min(70dvh,34rem)] w-80 overflow-y-auto p-1.5">{[...new Set(list.map((r) => r.group))].map((group) => <div key={group}><p className="px-2.5 pt-2 pb-1 text-xs font-semibold text-muted-foreground">{group}</p><ul>{list.filter((r) => r.group === group).map((r) => <li key={r.key}><a href={`#report:${r.key}`} aria-current={r.key === here ? 'page' : undefined} onClick={() => setOpen(false)} className={cn('block rounded-md px-2.5 py-1.5 text-[13px] outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring', r.key === here && 'bg-accent font-medium text-accent-foreground')}>{r.title}</a></li>)}</ul></div>)}</PopoverContent></Popover>
  )
}

/** The answer of the report above its rows. The bars narrow the report to what they name. */
function Summary({ r, onPick }: { r: Report; onPick: (label: string) => void }) {
  const chart = r.chart, high = Math.max(1, ...(chart?.bars ?? []).map((b) => b.value)), say = (v: number, type: 'qty' | 'money') => (type === 'money' ? brief(v) : n(v))
  return (
    <section aria-label="Summary" className={cn('grid shrink-0 gap-px overflow-hidden rounded-lg border bg-border shadow-(--elev-1)', chart && '@4xl/page:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]')}>
      <dl className={cn('grid grid-cols-2 gap-px', !chart && '@3xl/page:[grid-template-columns:repeat(var(--count),minmax(0,1fr))]')} style={{ '--count': r.figures!.length } as React.CSSProperties}>{r.figures!.map((f, i) => (
        <div key={f.label} className={cn('bg-card px-4 py-2.5', i === 0 && r.figures!.length % 2 === 1 && (chart ? 'col-span-2' : '@max-3xl/page:col-span-2'))}><dt className="text-[13px] text-muted-foreground">{f.label}</dt><dd><span className={cn('text-xl font-semibold tracking-tight tabular-nums', f.alert && 'text-destructive')} title={f.type === 'money' ? money(f.value as number) : undefined}>{f.type === 'date' ? day(f.value as string) : f.type === 'money' ? money(f.value as number) : n(f.value as number)}</span>{f.note && <span className="ms-1.5 inline-block text-xs text-muted-foreground">{f.note}</span>}</dd></div>))}</dl>
      {chart && <div className="min-w-0 bg-card px-4 py-2.5"><h2 className="text-[13px] text-muted-foreground">{chart.title}</h2>
        <ul className="mt-1.5 grid gap-0.5">{chart.bars.map((b) => <li key={b.label}><button type="button" title={`${b.label}: ${chart.type === 'money' ? money(b.value) : n(b.value)}. Show only this`} onClick={() => onPick(b.label)} className="grid w-full grid-cols-[minmax(0,11rem)_minmax(0,1fr)_4.5rem] items-center gap-3 rounded px-1 py-px text-start text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><span className="truncate">{b.label}</span><span className="h-2.5"><span className="block h-full rounded-e bg-primary" style={{ width: `max(2px, ${(b.value / high) * 100}%)` }} /></span><span className="text-end font-medium tabular-nums">{say(b.value, chart.type)}</span></button></li>)}
          {chart.rest && <li className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_4.5rem] items-center gap-3 px-1 py-px text-xs text-muted-foreground"><span>{n(chart.rest.count)} others together</span><span /><span className="text-end tabular-nums">{say(chart.rest.value, chart.type)}</span></li>}</ul></div>}
    </section>
  )
}

type Column = Report['columns'][number]
const day = (v: string) => formatDay(v, { day: 'numeric', month: 'short', year: 'numeric' })
/** The columns of money where some amount has paise. Only those show them, so the amounts of a column stay in line. */
const withPaise = (r: Report) => new Set(r.columns.flatMap((c, i) => (c.type === 'money' && [...r.rows.map((x) => x[i]), ...r.groups.map((g) => g.sums[i])].some((v) => typeof v === 'number' && Math.round(v * 100) % 100 !== 0) ? [i] : [])))
const show = (v: string | number | null | undefined, type: Column['type'], paise = false) => (v == null || v === '' ? '' : type === 'date' ? day(v as string) : type === 'money' ? (v as number).toLocaleString('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: paise ? 2 : 0, maximumFractionDigits: paise ? 2 : 0 }) : type === 'qty' ? n(v as number) : v)
const STATES = ['Status', 'Inspection', 'Class', 'Result', 'Direction']
const tone = (v: string) => (/overdue|^late|reject|non-moving|anyway|refused/i.test(v) ? 'danger' : /unpaid|pending|slow|wait|part/i.test(v) ? 'warning' : /^(paid|approved|matche|authorised|followed|fully|inward)/i.test(v) ? 'success' : /open|outward|arrive/i.test(v) ? 'info' : 'default')
const isNumber = (c: Column) => c.type === 'qty' || c.type === 'money'
/** Where the totals start. The columns before it carry the name of the group. */
const firstSum = (r: Report) => Math.min(r.columns.length, ...[r.sums, ...r.groups.map((g) => g.sums)].flatMap((x) => Object.keys(x).map(Number)))

interface State { words?: string; only?: string; f: Record<string, string>; sort: string; group: string; page: number; open: string[] }
const START: State = { f: {}, sort: '', group: '', page: 1, open: [] }
/** Where each report was left, so that Back returns to it. */
const kept = new Map<string, State>()

/** Opens a report already narrowed, such as the statement of one vendor. */
export const showReport = (id: string, f: Record<string, string>) => { kept.set(id, { ...START, f }) }

const asked = ({ f, sort, group, words = '', only = '' }: State) => new URLSearchParams(Object.entries({ ...f, when: '', q: words.trim(), only, sort, group }).filter(([, v]) => v)).toString()

export function ReportPage({ id, nav }: { id: string; nav: Nav }) {
  const { user } = useDesk(), list = useApi<ReportInfo[]>('reports/').data ?? [], info = list.find((r) => r.key === id), [recent, setRecent] = useKept<string[]>(lately(user.id), []), [summary, setSummary] = useKept('report-summary', true), [state, setState] = React.useState(() => kept.get(id) ?? START), { f, sort, group, page, open, words = '', only } = state, [size, setSize] = useSize()
  const set = (part: Partial<State>) => { const next = { ...state, page: 1, ...part }; kept.set(id, next); setState(next) }
  const visit = React.useEffectEvent(() => setRecent([id, ...recent.filter((x) => x !== id)].slice(0, 5)))
  React.useEffect(() => visit(), [id])
  const query = asked({ ...state, words: React.useDeferredValue(words) }), shown = `${query}&page=${page}&size=${size}`
  const report = useQuery({ queryKey: [`reports/${id}/`, shown], queryFn: () => call<Report>('GET', `reports/${id}/?${shown}`), placeholderData: keepPreviousData }), r = report.data
  const has = (name: string) => info?.filters.includes(name), narrowed = !!words || !!only || Object.values(f).some(Boolean), paise = r ? withPaise(r) : new Set<number>()
  const from = r ? firstSum(r) : 0, flip = (value: string) => set({ page, open: open.includes(value) ? open.filter((x) => x !== value) : [...open, value] })
  // The arrows go up and down, Enter opens a record or a group, Page Up and Page Down turn the page.
  const keys = (e: React.KeyboardEvent<HTMLElement>) => {
    const row = e.target as HTMLElement
    if (row.tagName !== 'TR' || e.ctrlKey || e.metaKey || e.altKey || !r) return
    const all = [...row.closest('table')!.querySelectorAll<HTMLElement>('tbody tr[tabindex]')], at = all.indexOf(row), to = ({ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 } as Record<string, number>)[e.key], turn = page + ({ PageDown: 1, PageUp: -1 }[e.key] ?? 0)
    if (to != null) { e.preventDefault(); all[to]?.focus() } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); row.click() }
    else if (turn !== page) { e.preventDefault(); if (turn >= 1 && turn <= Math.ceil(r.total / size)) set({ page: turn }) }
  }
  return (
    <Page fill title={info?.title ?? 'Report'} note={info?.note} act={<><Switch list={list} here={id} /><Button data-print variant="outline" disabled={!r?.count} onClick={() => nav.go(`paper:report:${id}`)}><PrinterIcon />Print</Button><Button variant="outline" asChild><a href={`/api/v1/reports/${id}/?${query}${query && '&'}excel=1`}><DownloadIcon />Excel</a></Button></>}>
      {summary && !!r?.figures?.length && <Summary r={r} onPick={(label) => set({ only: label })} />}
      <div className={card((r?.group ? r.groups.reduce((a, g) => a + (open.includes(g.value) ? g.count + 1 : 1), 0) : r?.rows.length ?? 9) > 8)}>
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2 empty:hidden">
          <div className="w-full @2xl/page:w-56"><Input type="search" aria-label="Search in this report" placeholder="Search in this report" leftIcon={<SearchIcon />} value={words} onChange={(e) => set({ words: e.target.value })} /></div>
          {has('dates') && <FilterBox filter="dates" f={f} onChange={(part) => set({ f: { ...f, ...part } })} />}
          {has('item') && may(user, 'view_stock') && <div className="w-full @2xl/page:w-60"><ItemPicker placeholder="All items" value={f.item ?? ''} onPicked={(x) => x.focus()} onChange={(item) => set({ f: { ...f, item } })} /></div>}
          {has('vendor') && <FilterBox filter="vendor" f={f} onChange={(part) => set({ f: { ...f, ...part } })} />}
          {!!r?.groupable.length && <div className={cn('w-full @2xl/page:w-52', group && '[&>select]:border-primary [&>select]:bg-accent [&>select]:font-medium [&>select]:text-accent-foreground')}><Choice label="Group by" value={group} onChange={(to) => set({ group: to, open: [] })} options={[['', 'Not grouped'], ...r.groupable.map((x) => [x, `Grouped by ${x === 'Item Code' ? 'item' : x.toLowerCase()}`] as const)]} /></div>}
          {only && <button type="button" onClick={() => set({ only: '' })} aria-label={`Stop showing only ${only}`} className="flex h-(--control-h) max-w-72 items-center gap-1.5 rounded-md border border-primary bg-accent px-2.5 text-[13px] font-medium text-accent-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="truncate">Only {only}</span><XIcon className="size-3.5 shrink-0" /></button>}
          {(narrowed || group || sort) && <Button variant="ghost" onClick={() => set({ ...START, words: '', only: '' })}>Clear</Button>}
          <span className="ms-auto flex items-center gap-1">{!!r?.group && r.groups.length > 0 && <Button variant="ghost" onClick={() => set({ page, open: open.length ? [] : r.groups.map((g) => g.value) })}>{open.length ? 'Close all' : 'Open all'}</Button>}<Button variant="ghost" aria-pressed={summary} disabled={!r?.figures?.length} onClick={() => setSummary(!summary)}><BarChartIcon />{summary ? 'Hide summary' : 'Show summary'}</Button></span>
        </div>
        {report.isError ? <p role="alert" className="p-4 text-sm font-medium text-destructive">{report.error.message}</p> : !r ? <div role="status" aria-label="Loading" className="grid gap-3 p-4">{[1, 2, 3, 4, 5].map((k) => <span key={k} className="h-8 animate-pulse rounded-lg bg-secondary" />)}</div>
          : r.count === 0 ? <p className="px-4 py-10 text-center text-[13px] text-muted-foreground">{narrowed ? 'Nothing to show for this choice. Press Clear to see everything.' : 'There is nothing in this report yet.'}</p> : <>
          <div className={cn(frame, 'transition-opacity', report.isPlaceholderData && 'opacity-60')} role="region" aria-label={r.title}><table className="w-full border-collapse text-[13px]" onKeyDown={keys}>
            <thead><tr>{r.columns.map((c) => { const on = sort.replace(/^-/, '') === c.label, down = sort.startsWith('-'); return <th key={c.label} scope="col" aria-sort={on ? (down ? 'descending' : 'ascending') : undefined} className={cn(headCell, 'whitespace-nowrap font-medium text-muted-foreground', isNumber(c) ? 'text-end' : 'text-start')}>
              <button type="button" onClick={() => set({ sort: !on ? (isNumber(c) ? `-${c.label}` : c.label) : down === isNumber(c) ? (down ? c.label : `-${c.label}`) : '' })} className={cn('inline-flex items-center gap-1 rounded font-medium outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-3', on && 'text-foreground')}>{c.label}{on ? (down ? <ArrowDownIcon /> : <ArrowUpIcon />) : <SortIcon className="opacity-40" />}</button></th> })}</tr></thead>
            <tbody>
              {r.group ? r.groups.map((g, k) => { const on = open.includes(g.value); return <React.Fragment key={g.value}>
                <tr tabIndex={k ? -1 : 0} aria-expanded={on} onClick={() => flip(g.value)} className="cursor-pointer scroll-mt-9 border-t bg-secondary/60 outline-none hover:bg-secondary focus-visible:bg-accent">
                  <td colSpan={from} className="px-2.5 py-1.5"><span className="flex items-center gap-2"><ChevronRightIcon className={cn('size-4 shrink-0 text-muted-foreground transition-transform', on && 'rotate-90')} /><span className="font-semibold">{g.label}</span>{g.note && <span className="truncate">{g.note}</span>}<span className="text-xs whitespace-nowrap text-muted-foreground">{plural(g.count, 'row')}</span></span></td>
                  {r.columns.slice(from).map((c, i) => <td key={c.label} className="px-2.5 py-1.5 text-end font-semibold whitespace-nowrap tabular-nums">{show(g.sums[from + i], c.type, paise.has(from + i))}</td>)}
                </tr>
                {on && <GroupRows path={`reports/${id}/?${query}&within=${encodeURIComponent(g.value)}&size=100`} />}
              </React.Fragment> }) : <Rows r={r} first />}
            </tbody>
            {Object.keys(r.sums).length > 0 && <tfoot><tr className="font-semibold">{[<td key="total" colSpan={from} className={foot}>Total of {r.count === 1 ? 'the one row' : `all ${n(r.count)} rows`}</td>, ...r.columns.slice(from).map((c, i) => <td key={c.label} className={cn(foot, 'text-end whitespace-nowrap tabular-nums')}>{show(r.sums[from + i], c.type, paise.has(from + i) || (c.type === 'money' && Math.round((r.sums[from + i] ?? 0) * 100) % 100 !== 0))}</td>)]}</tr></tfoot>}
          </table></div>
          <div className="shrink-0 border-t px-4 py-2"><Pager page={r.page} size={size} total={r.total} onPage={(to) => set({ page: to })} onSize={(v) => { setSize(v); set({ page: 1 }) }} /></div></>}
      </div>
    </Page>
  )
}
const foot = 'sticky bottom-0 border-t bg-secondary px-2.5 py-2'

/** The rows of a report. A row opens its document, and a code, number or vendor in it opens its own page. */
function Rows({ r, first }: { r: Report; first?: boolean }) {
  const paise = withPaise(r)
  return r.rows.map((cells, k) => { const to = r.links[k]?.row; return (
    <tr key={k} tabIndex={first && !k ? 0 : -1} onClick={(e) => { if (to && !(e.target as Element).closest('a') && !getSelection()?.toString()) location.hash = to }} className={cn('scroll-mt-9 border-t outline-none hover:bg-muted focus-visible:bg-accent', to && 'cursor-pointer')}>
      {cells.map((v, c) => { const { type, label } = r.columns[c]!, where = r.links[k]?.cells[c], bad = (typeof v === 'number' && v < 0) || (label === 'Days late' && !!v); return (
        <td key={c} className={cn('max-w-72 px-2.5 py-1.5 align-top', type === 'text' ? (String(v ?? '').length > 26 ? 'min-w-48' : 'whitespace-nowrap') : 'whitespace-nowrap tabular-nums', isNumber(r.columns[c]!) && 'text-end', bad && 'font-medium text-destructive', type === 'money' && c === cells.length - 1 && 'font-medium')}>
          {v === 0 || v == null || v === '' ? <span className="text-muted-foreground/60">-</span> : where ? <a href={`#${where}`} tabIndex={-1} className={link}>{show(v, type)}</a> : STATES.includes(label) ? <Badge variant={tone(String(v))}>{v}</Badge> : show(v, type, paise.has(c))}</td>) })}
    </tr>) })
}
function GroupRows({ path }: { path: string }) {
  const { data, isError, error } = useQuery({ queryKey: [path], queryFn: () => call<Report>('GET', path) })
  if (!data) return <tr className="border-t"><td colSpan={99} className="px-9 py-2 text-xs text-muted-foreground">{isError ? error.message : 'Loading'}</td></tr>
  return <><Rows r={data} />{data.total > data.rows.length && <tr className="border-t"><td colSpan={99} className="px-9 py-2 text-xs text-muted-foreground">The first {data.rows.length} of {n(data.total)} rows. Use a filter to see the others, or download the Excel file.</td></tr>}</>
}

/** The report as a PDF, the way it was left on the screen: with its filters, order and groups. */
export const reportAddress = (id: string) => `reports/${id}/?${asked(kept.get(id) ?? START)}&pdf=1`
