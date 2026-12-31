import { keepPreviousData, useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { call, may, useApi, type Report, type ReportInfo } from './api'
import { Button } from './components/ui/button'
import { plural } from './components/ui/format'
import { ArrowDownIcon, ArrowUpIcon, ChevronRightIcon, DownloadIcon, PrinterIcon, SortIcon } from './components/ui/icons'
import { cn } from './lib/utils'
import { FilterBox, Pager, card, frame, headCell, useSize } from './listing'
import { Choice, ItemPicker, Load, Page, Part, Row, formatDay, link, n, useDesk, type Nav } from './parts'

export function Reports({ nav }: { nav: Nav }) {
  return <Load query={useApi<ReportInfo[]>('reports/')}>{(list) => (
  <Page title="Reports" note="Each one can be filtered, grouped, printed and downloaded to Excel."><div className="grid grid-cols-1 items-start gap-4 @3xl/page:grid-cols-2">{[...new Set(list.map((r) => r.group))].map((group) => <Part key={group} title={group}><ul className="-mx-3">{list.filter((r) => r.group === group).map((r) => <Row key={r.key} onClick={() => nav.go(`report:${r.key}`)} title={r.title} note={r.note} />)}</ul></Part>)}</div></Page>
)}</Load>
}

type Column = Report['columns'][number]
const day = (v: string) => formatDay(v, { day: 'numeric', month: 'short', year: 'numeric' })
const show = (v: string | number | null | undefined, type: Column['type']) => (v == null || v === '' ? '' : type === 'date' ? day(v as string) : type === 'money' ? (v as number).toLocaleString('en-IN', { style: 'currency', currency: 'INR' }) : type === 'qty' ? n(v as number) : v)
const isNumber = (c: Column) => c.type === 'qty' || c.type === 'money'
/** Where the totals start. The columns before it carry the name of the group. */
const firstSum = (r: Report) => Math.min(r.columns.length, ...[r.sums, ...r.groups.map((g) => g.sums)].flatMap((x) => Object.keys(x).map(Number)))

interface State { f: Record<string, string>; sort: string; group: string; page: number; open: string[] }
const START: State = { f: {}, sort: '', group: '', page: 1, open: [] }
/** Where each report was left, so that Back returns to it. */
const kept = new Map<string, State>()

/** Opens a report already narrowed, such as the statement of one vendor. */
export const showReport = (id: string, f: Record<string, string>) => { kept.set(id, { ...START, f }) }

const asked = ({ f, sort, group }: State) => new URLSearchParams(Object.entries({ ...f, when: '', sort, group }).filter(([, v]) => v)).toString()

export function ReportPage({ id, nav }: { id: string; nav: Nav }) {
  const { user } = useDesk(), info = useApi<ReportInfo[]>('reports/').data?.find((r) => r.key === id), [state, setState] = React.useState(() => kept.get(id) ?? START), { f, sort, group, page, open } = state, [size, setSize] = useSize()
  const set = (part: Partial<State>) => { const next = { ...state, page: 1, ...part }; kept.set(id, next); setState(next) }
  const query = asked(state), shown = `${query}&page=${page}&size=${size}`
  const report = useQuery({ queryKey: [`reports/${id}/`, shown], queryFn: () => call<Report>('GET', `reports/${id}/?${shown}`), placeholderData: keepPreviousData }), r = report.data
  const has = (name: string) => info?.filters.includes(name), narrowed = Object.values(f).some(Boolean)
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
    <Page fill title={info?.title ?? 'Report'} note={info?.note} act={<><Button data-print variant="outline" disabled={!r?.count} onClick={() => nav.go(`paper:report:${id}`)}><PrinterIcon />Print</Button><Button variant="outline" asChild><a href={`/api/v1/reports/${id}/?${query}${query && '&'}excel=1`}><DownloadIcon />Excel</a></Button></>}>
      <div className={card((r?.group ? r.groups.reduce((a, g) => a + (open.includes(g.value) ? g.count + 1 : 1), 0) : r?.rows.length ?? 9) > 8)}>
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2 empty:hidden">
          {has('dates') && <FilterBox filter="dates" f={f} onChange={(part) => set({ f: { ...f, ...part } })} />}
          {has('item') && may(user, 'view_stock') && <div className="w-full @2xl/page:w-60"><ItemPicker placeholder="All items" value={f.item ?? ''} onPicked={(x) => x.focus()} onChange={(item) => set({ f: { ...f, item } })} /></div>}
          {has('vendor') && <FilterBox filter="vendor" f={f} onChange={(part) => set({ f: { ...f, ...part } })} />}
          {!!r?.groupable.length && <div className={cn('w-full @2xl/page:w-52', group && '[&>select]:border-primary [&>select]:bg-accent [&>select]:font-medium [&>select]:text-accent-foreground')}><Choice label="Group by" value={group} onChange={(to) => set({ group: to, open: [] })} options={[['', 'Not grouped'], ...r.groupable.map((x) => [x, `Grouped by ${x === 'Item Code' ? 'item' : x.toLowerCase()}`] as const)]} /></div>}
          {(narrowed || group || sort) && <Button variant="ghost" onClick={() => set(START)}>Clear</Button>}
          {!!r?.group && r.groups.length > 0 && <Button variant="ghost" className="ms-auto" onClick={() => set({ page, open: open.length ? [] : r.groups.map((g) => g.value) })}>{open.length ? 'Close all' : 'Open all'}</Button>}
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
                  {r.columns.slice(from).map((c, i) => <td key={c.label} className="px-2.5 py-1.5 text-end font-semibold whitespace-nowrap tabular-nums">{show(g.sums[from + i], c.type)}</td>)}
                </tr>
                {on && <GroupRows path={`reports/${id}/?${query}&within=${encodeURIComponent(g.value)}&size=100`} />}
              </React.Fragment> }) : <Rows r={r} first />}
            </tbody>
            {Object.keys(r.sums).length > 0 && <tfoot><tr className="font-semibold">{[<td key="total" colSpan={from} className={foot}>Total of {r.count === 1 ? 'the one row' : `all ${n(r.count)} rows`}</td>, ...r.columns.slice(from).map((c, i) => <td key={c.label} className={cn(foot, 'text-end whitespace-nowrap tabular-nums')}>{show(r.sums[from + i], c.type)}</td>)]}</tr></tfoot>}
          </table></div>
          <div className="shrink-0 border-t px-4 py-2"><Pager page={r.page} size={size} total={r.total} onPage={(to) => set({ page: to })} onSize={(v) => { setSize(v); set({ page: 1 }) }} /></div></>}
      </div>
    </Page>
  )
}
const foot = 'sticky bottom-0 border-t bg-secondary px-2.5 py-2'

/** The rows of a report. A row opens its document, and a code, number or vendor in it opens its own page. */
function Rows({ r, first }: { r: Report; first?: boolean }) {
  return r.rows.map((cells, k) => { const to = r.links[k]?.row; return (
    <tr key={k} tabIndex={first && !k ? 0 : -1} onClick={(e) => { if (to && !(e.target as Element).closest('a') && !getSelection()?.toString()) location.hash = to }} className={cn('scroll-mt-9 border-t outline-none hover:bg-muted focus-visible:bg-accent', to && 'cursor-pointer')}>
      {cells.map((v, c) => { const { type } = r.columns[c]!, where = r.links[k]?.cells[c]; return <td key={c} className={cn('max-w-72 px-2.5 py-1.5 align-top', type === 'text' ? (String(v ?? '').length > 26 ? 'min-w-48' : 'whitespace-nowrap') : 'whitespace-nowrap tabular-nums', isNumber(r.columns[c]!) && 'text-end', typeof v === 'number' && v < 0 && 'text-destructive')}>{where ? <a href={`#${where}`} tabIndex={-1} className={link}>{show(v, type)}</a> : show(v, type)}</td> })}
    </tr>) })
}
function GroupRows({ path }: { path: string }) {
  const { data, isError, error } = useQuery({ queryKey: [path], queryFn: () => call<Report>('GET', path) })
  if (!data) return <tr className="border-t"><td colSpan={99} className="px-9 py-2 text-xs text-muted-foreground">{isError ? error.message : 'Loading'}</td></tr>
  return <><Rows r={data} />{data.total > data.rows.length && <tr className="border-t"><td colSpan={99} className="px-9 py-2 text-xs text-muted-foreground">The first {data.rows.length} of {n(data.total)} rows. Use a filter to see the others, or download the Excel file.</td></tr>}</>
}

/** The report as a PDF, the way it was left on the screen: with its filters, order and groups. */
export const reportAddress = (id: string) => `reports/${id}/?${asked(kept.get(id) ?? START)}&pdf=1`
