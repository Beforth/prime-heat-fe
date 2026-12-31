import * as React from 'react'

import { may, useApi, type ItemRate, type ItemRates, type Order, type Purchase, type VendorDetail, type VendorItem, type VendorRate } from './api'
import { Badge } from './components/ui/badge'
import { Button } from './components/ui/button'
import { formatCurrency, plural } from './components/ui/format'
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, ReceiptIcon } from './components/ui/icons'
import { Input } from './components/ui/input'
import { Segmented } from './components/ui/segmented'
import { cn } from './lib/utils'
import { Dash, Listing, Pair, Two, type Col } from './listing'
import { HistoryPart, VendorEdit, orderCols, sees } from './lists'
import { Load, None, Note, Page, Part, formatDay, link, money, n, sum, today, useDesk, type Nav } from './parts'
import { showReport } from './reports'
import { buyUnit } from './units'

/** A rate keeps its paise: ₹2.50 is not ₹3. */
export const rate = (value: number) => formatCurrency(value, { decimals: Number.isInteger(value) ? 0 : 2 })
const on = (day: string) => formatDay(day, { day: 'numeric', month: 'short', year: 'numeric' })

/** Dearer is red with an arrow up, cheaper is green with an arrow down. */
export const Change = ({ of }: { of: number | null | undefined }) => (of == null ? <Dash /> : of === 0 ? <span className="text-muted-foreground">Same</span>
  : <span className={cn('inline-flex items-center gap-0.5 font-medium [&_svg]:size-3', of > 0 ? 'text-destructive' : 'text-success')}>{of > 0 ? <ArrowUpIcon aria-label="Costlier by" /> : <ArrowDownIcon aria-label="Cheaper by" />}{n(Math.abs(of))}%</span>)

// ---------------------------------------------------------------- all items

const RATE_COLS: Col<ItemRate>[] = [
  { head: 'Item Code', value: (r) => r.item.code, cell: (r) => r.item.code }, { head: 'Material', value: (r) => r.item.description, cell: (r) => <Two title={r.item.description} note={`per ${buyUnit(r.item)}`} /> },
  { head: 'Last rate', value: (r) => r.last?.rate ?? -1, end: true, cell: (r) => (r.last ? <b className="font-semibold">{rate(r.last.rate)}</b> : <Dash />) }, { head: 'Change', value: (r) => r.change ?? 0, end: true, cell: (r) => <Change of={r.change} /> },
  { head: 'Last bought', value: (r) => r.last?.on ?? '', cell: (r) => (r.last ? <Pair top={on(r.last.on)} note={r.last.vendor.name} /> : <Dash />) },
  { head: 'Cheapest vendor now', value: (r) => r.vendors[0]?.name ?? '', cell: (r) => (r.vendors.length > 1 ? <Two title={r.vendors[0]!.name} note={rate(r.vendors[0]!.last)} /> : <Dash />) },
  { head: 'Lowest', value: (r) => r.lowest ?? -1, end: true, cell: (r) => (r.lowest == null ? <Dash /> : rate(r.lowest)) }, { head: 'Highest', value: (r) => r.highest ?? -1, end: true, cell: (r) => (r.highest == null ? <Dash /> : rate(r.highest)) }, { head: 'Average', value: (r) => r.average ?? -1, end: true, cell: (r) => (r.average == null ? <Dash /> : rate(r.average)) },
  { head: 'Times', value: (r) => r.times, end: true, cell: (r) => r.times || <Dash /> },
]
const rateWords = (r: ItemRate) => `${r.item.code} ${r.item.description} ${r.vendors.map((v) => v.name).join(' ')}`
const rateKeep = (r: ItemRate, f: Record<string, string>) => (f.view === 'up' ? (r.change ?? 0) > 0 : f.view === 'down' ? (r.change ?? 0) < 0 : f.view === 'choice' ? r.vendors.length > 1 : f.view === 'never' ? !r.times : true)
export const Rates = () => (
  <Load query={useApi<ItemRate[]>('rates/')}>{(rows) => (
    <Page fill title="Rates" note="What each item was bought for so far, from the Purchase Orders. Click an item to see every purchase and compare vendors.">
      <Listing id="rates" rows={rows} cols={RATE_COLS} find="Item Code, material or vendor" look={rateWords} keep={rateKeep} open={(r) => `item:${r.id}:rates`} empty="No items yet."
        filters={[{ name: 'view', label: 'All', options: [['up', 'Rate went up'], ['down', 'Rate went down'], ['choice', 'More than one vendor'], ['never', 'Not bought yet']] }]} />
    </Page>
  )}</Load>
)

// ---------------------------------------------------------------- one item

const W = 560, H = 190, T = 22, B = 26
/** The rate over time. The scale starts near the lowest rate, because a change of a few percent has to be visible. */
function RateChart({ list, uom, total }: { list: Purchase[]; uom: string; total: number }) {
  const [at, setAt] = React.useState<number>(), dots = React.useMemo(() => [...list].reverse(), [list])
  const all = dots.map((p) => p.rate), pad = (Math.max(...all) - Math.min(...all)) * 0.2 || Math.max(...all) * 0.1 || 1
  const low = Math.max(0, Math.min(...all) - pad), high = Math.max(...all) + pad
  // The last rate stands to the right of its dot, clear of the line and the dates.
  const R = 14 + rate(all.at(-1)!).length * 7.5
  const scale = (v: number) => formatCurrency(v, { decimals: high < 20 ? 2 : 0 }), L = Math.max(58, 14 + scale(high).length * 7)
  // One step per order, not per day: two purchases on one day would hide each other.
  const x = (i: number) => L + (i / (dots.length - 1)) * (W - L - R), y = (v: number) => T + (1 - (v - low) / (high - low)) * (H - T - B)
  const near = (e: React.PointerEvent<SVGSVGElement>) => { const box = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - box.left) / box.width) * W; setAt(dots.reduce((best, _, i) => (Math.abs(x(i) - px) < Math.abs(x(best) - px) ? i : best), 0)) }
  const last = dots.length - 1, dot = last < 30 ? 4.5 : last < 70 ? 3 : 0, marks = last < 3 ? [0, last] : [0, Math.round(last / 3), Math.round((last * 2) / 3), last]
  const seen = at != null ? dots[at] : undefined
  return (
    <figure className="relative w-full max-w-160">
      <figcaption className="text-[13px] font-medium">Rate per {uom}, {last + 1 < total ? `${last + 1} of ${total} orders` : `${total} orders`}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full touch-pan-y" role="img" aria-label={`Rate per ${uom} from ${rate(all[0]!)} to ${rate(all[last]!)}. Every value is in the table below.`} onPointerMove={near} onPointerLeave={() => setAt(undefined)}>
        {[low, (low + high) / 2, high].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="stroke-border" /><text x={L - 8} y={y(v) + 4} textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">{scale(v)}</text></g>)}
        {marks.map((i) => <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === last ? 'end' : 'middle'} className="fill-muted-foreground text-[11px]">{on(dots[i]!.on)}</text>)}
        {at != null && <line x1={x(at)} x2={x(at)} y1={T} y2={H - B} className="stroke-muted-foreground/40" />}
        <polyline points={dots.map((p, i) => `${x(i)},${y(p.rate)}`).join(' ')} fill="none" strokeWidth="2" strokeLinejoin="round" className="stroke-primary" />
        {dots.map((p, i) => <circle key={p.id} cx={x(i)} cy={y(p.rate)} r={i === at ? 6 : i === last ? 4.5 : dot} strokeWidth={dot > 4 || i === at || i === last ? 2 : 0} className="fill-primary stroke-background" />)}
        {at == null && <text x={x(last) + 10} y={y(all[last]!) + 4} className="fill-foreground text-[12px] font-semibold">{rate(all[last]!)}</text>}
      </svg>
      {seen && <div className="pointer-events-none absolute top-6 z-10 rounded-lg border bg-popover px-3 py-2 text-xs whitespace-nowrap shadow-lg" style={{ left: `${(x(at!) / W) * 100}%`, transform: `translateX(${x(at!) > W / 2 ? '-108%' : '8%'})` }}><p className="text-sm font-semibold tabular-nums">{rate(seen.rate)}</p><p>{seen.vendor.name}</p><p className="text-muted-foreground">{on(seen.on)}, {n(seen.quantity)} {uom}, {seen.po.number}</p></div>}
    </figure>
  )
}

const VENDOR_COLS = (uom: string): Col<VendorRate>[] => [
  { head: 'Vendor', cell: (v) => v.name }, { head: 'Last rate', value: (v) => v.last, end: true, cell: (v) => <b className="font-semibold">{rate(v.last)}</b> }, { head: 'Compared', cell: (v) => (v.dearer ? <span className="text-destructive">{n(v.dearer)}% costlier</span> : <Badge variant="success">Cheapest</Badge>) },
  { head: 'Last bought', value: (v) => v.last_on, cell: (v) => on(v.last_on) }, { head: 'Lowest', value: (v) => v.lowest, end: true, cell: (v) => rate(v.lowest) }, { head: 'Average', value: (v) => v.average, end: true, cell: (v) => rate(v.average) }, { head: 'Ordered', value: (v) => v.quantity, end: true, cell: (v) => `${n(v.quantity)} ${uom}` }, { head: 'Times', value: (v) => v.times, end: true, cell: (v) => v.times },
]
const PURCHASE_COLS = (uom: string): Col<Purchase>[] => [
  { head: 'Order no.', value: (p) => p.po.number, cell: (p) => p.po.number }, { head: 'Date', value: (p) => p.on, cell: (p) => on(p.on) }, { head: 'Vendor', value: (p) => p.vendor.name, cell: (p) => p.vendor.name }, { head: 'Quantity', value: (p) => p.quantity, end: true, cell: (p) => `${n(p.quantity)} ${uom}` },
  { head: 'Rate', value: (p) => p.rate, end: true, cell: (p) => <b className="font-semibold">{rate(p.rate)}</b> }, { head: 'Against the time before', value: (p) => p.change ?? 0, end: true, cell: (p) => <Change of={p.change} /> }, { head: 'Amount', total: (p) => p.amount, value: (p) => p.amount, end: true, cell: (p) => money(p.amount) },
]
/** Everything known about what an item costs. It stands on the item's own page. */
export function RatesPart({ id, jump }: { id: number; jump?: boolean }) {
  const query = useApi<ItemRates>(`rates/${id}/`), box = React.useRef<HTMLDivElement>(null), ready = !!query.data
  // Someone who came from a list of rates lands on the rates, after the page has put itself at the top.
  React.useEffect(() => { if (!jump || !ready) return; const wait = setTimeout(() => box.current?.scrollIntoView(), 50); return () => clearTimeout(wait) }, [jump, ready])
  return <div ref={box} id="rates" className="scroll-mt-6"><Load query={query}>{(r) => <RatesOf r={r} />}</Load></div>
}

type Period = { pick: '3' | '6' | '12' | 'all' | 'own'; start: string; end: string }
const PERIODS = [{ value: '3', label: '3 months' }, { value: '6', label: '6 months' }, { value: '12', label: '1 year' }, { value: 'all', label: 'All time' }, { value: 'own', label: 'Choose dates' }] as const
const monthsAgo = (months: number) => { const [y, m, d] = today().split('-').map(Number) as [number, number, number], last = new Date(Date.UTC(y, m - months, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 - months, Math.min(d, last))).toISOString().slice(0, 10) }
const within = (list: Purchase[], { pick, start, end }: Period) => { const from = pick === 'own' ? start : pick === 'all' ? '' : monthsAgo(Number(pick)); return list.filter((p) => p.on >= from && (pick !== 'own' || !end || p.on <= end)) }
/** The period chosen for each item, so that Back returns to it. */
const chosen = new Map<number, Period>()
/** Old rates say little about today, so an item with enough recent orders opens on the last year. */
const opens = (list: Purchase[]): Period => { const year: Period = { pick: '12', start: '', end: '' }; return within(list, year).length > 1 ? year : { ...year, pick: 'all' } }

function RatesOf({ r }: { r: ItemRates }) {
  const [period, setPeriod] = React.useState(() => chosen.get(r.id) ?? opens(r.history)), choose = (part: Partial<Period>) => { const next = { ...period, ...part }; chosen.set(r.id, next); setPeriod(next) }
  const list = React.useMemo(() => within(r.history, period), [r.history, period]), paid = list.map((p) => p.rate)
  const u = buyUnit(r.item), mine = React.useMemo(() => VENDOR_COLS(u), [u]), theirs = React.useMemo(() => PURCHASE_COLS(u), [u])
  const first = r.opening && `It was brought into the system at ${rate(r.opening.rate)} per ${u} on ${on(r.opening.on)}.`
  if (!r.last) return <Part title="Rates so far"><None>This item was not bought through an order yet. {first}</None></Part>
  const facts: [string, React.ReactNode, string][] = list.length ? [['Lowest', rate(Math.min(...paid)), ''], ['Highest', rate(Math.max(...paid)), ''], ['Average', rate(Math.round((sum(list.map((p) => p.amount)) / sum(list.map((p) => p.quantity))) * 100) / 100), 'by quantity']] : []
  return (
    <div className="grid grid-cols-1 gap-4"><Part title="Rates so far" more={`Bought ${plural(r.times, 'time')}`}>
      {r.times > 1 && <div role="group" aria-label="Period" className="-mx-4 -mt-4 mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2">
        <Segmented value={period.pick} onValueChange={(pick) => choose(pick === 'own' && !period.start ? { pick, start: list.at(-1)?.on ?? r.history.at(-1)!.on, end: today() } : { pick })} options={[...PERIODS]} className="max-w-full flex-wrap" />
        {period.pick === 'own' && (['start', 'end'] as const).map((k) => <label key={k} className="flex items-center gap-2 text-[13px] text-muted-foreground">{k === 'start' ? 'From' : 'To'}<Input type="date" className="w-[9.5rem]" value={period[k]} min={k === 'end' ? period.start : undefined} max={k === 'start' ? period.end || undefined : undefined} onChange={(e) => choose({ [k]: e.target.value })} /></label>)}
      </div>}
      <div className="grid grid-cols-1 items-start gap-x-10 gap-y-5 @3xl/page:grid-cols-2">
        <div className="grid gap-4">
          <div><p className="text-[13px] text-muted-foreground">Last rate</p><p className="flex flex-wrap items-baseline gap-x-3"><span className="text-3xl font-semibold tracking-tight">{rate(r.last.rate)}</span><span className="text-muted-foreground">per {u}</span>{r.change != null && <Change of={r.change} />}</p>
            <p className="mt-0.5 text-[13px]"><a className={link} href={`#vendor:${r.last.vendor.id}`}>{r.last.vendor.name}</a>, {on(r.last.on)}, <a className={link} href={`#order:${r.last.po.id}`}>{r.last.po.number}</a></p></div>
          {facts.length > 0 && <dl className="grid grid-cols-3 gap-4 border-t pt-3">{facts.map(([label, value, note]) => <div key={label}><dt className="text-[13px] text-muted-foreground">{label}</dt><dd className="text-lg font-semibold">{value}</dd>{note && <dd className="text-xs text-muted-foreground">{note}</dd>}</div>)}</dl>}
          {first && <p className="text-xs text-muted-foreground">{first}</p>}
        </div>
        {list.length > 1 ? <RateChart key={`${period.pick}${period.start}${period.end}`} list={list} uom={u} total={r.times} /> : r.times < 2 ? <None>The rate line appears after the second purchase.</None>
          : <None>{list.length ? 'Only one order' : 'No orders'} in this period, so there is no line to draw. <button type="button" className={link} onClick={() => choose({ pick: 'all' })}>Show all time</button></None>}
      </div></Part>
      {r.vendors.length > 1 && <Part title="Compare vendors" more="All time"><Listing bare id={`vendor-rates:${r.id}`} rows={r.vendors} cols={mine} open={(v) => `vendor:${v.id}`} empty="" /></Part>}
      <Part title="Every purchase" more="All time"><Listing id={`purchases:${r.id}`} rows={r.history} cols={theirs} open={(p) => `order:${p.po.id}`} empty="" /></Part>
    </div>
  )
}

/** Beside a rate that is being typed: what was paid before, and whether this is dearer. */
export function RateHint({ item, vendor, typed }: { item: number; vendor?: string; typed?: string }) {
  const r = useApi<ItemRate[]>('rates/').data?.find((x) => x.id === item)
  if (!r) return null
  if (!r.last) return <p className="text-xs text-muted-foreground">Not bought through an order yet.{r.opening && ` It came into the system at ${rate(r.opening.rate)} per ${buyUnit(r.item)}.`}</p>
  const now = Number(typed), gap = now ? ((now - r.last.rate) / r.last.rate) * 100 : 0, own = r.vendors.find((v) => String(v.id) === vendor), best = r.vendors[0]!
  return (
    <div className="grid gap-1.5 text-xs">
      <p className="text-muted-foreground">Last bought at <b className="font-semibold text-foreground">{rate(r.last.rate)}</b> from {r.last.vendor.name} on {on(r.last.on)}.{own && own.id !== r.last.vendor.id && ` This vendor last gave ${rate(own.last)}.`}{best.id !== r.last.vendor.id && best.id !== own?.id && ` Cheapest vendor: ${best.name}, ${rate(best.last)}.`}</p>
      {Math.abs(gap) >= 0.5 && <Note tone={gap > 0 ? 'warning' : 'success'}>{rate(Math.abs(now - r.last.rate))} ({n(Math.round(Math.abs(gap) * 10) / 10)}%) {gap > 0 ? 'more' : 'less'} per {buyUnit(r.item)} than last time.</Note>}
    </div>
  )
}

// ---------------------------------------------------------------- one vendor

const BOUGHT_COLS: Col<VendorItem>[] = [
  { head: 'Item Code', value: (i) => i.item.code, cell: (i) => i.item.code }, { head: 'Material', value: (i) => i.item.description, cell: (i) => <Two title={i.item.description} note={`per ${buyUnit(i.item)}`} /> }, { head: 'Last rate', value: (i) => i.last.rate, end: true, cell: (i) => <b className="font-semibold">{rate(i.last.rate)}</b> },
  { head: 'Change', value: (i) => i.change ?? 0, end: true, cell: (i) => <Change of={i.change} /> }, { head: 'Last bought', value: (i) => i.last.on, cell: (i) => on(i.last.on) }, { head: 'Lowest', value: (i) => i.lowest, end: true, cell: (i) => rate(i.lowest) }, { head: 'Average', value: (i) => i.average, end: true, cell: (i) => rate(i.average) },
  { head: 'Ordered', value: (i) => i.quantity, end: true, cell: (i) => `${n(i.quantity)} ${buyUnit(i.item)}` }, { head: 'Times', value: (i) => i.times, end: true, cell: (i) => i.times }, { head: 'Cheaper elsewhere', cell: (i) => (i.cheaper ? <Two title={i.cheaper.name} note={rate(i.cheaper.last)} /> : <Dash />) },
]
export function VendorPage({ id, nav }: { id: number; nav: Nav }) {
  const { user } = useDesk()
  return <Load query={useApi<VendorDetail>(`vendors/${id}/`)}>{(v) => (
    <Page title={v.name} record={v.name} facts={[v.contact, v.phone, v.email, v.gstin && `GSTIN ${v.gstin}`, `${plural(v.credit_days!, 'day')} credit from ${v.credit_from === 'grn' ? 'GRN' : 'invoice'} date`].filter(Boolean).join(', ')} act={<>{may(user, 'view_payments') && may(user, 'view_reports') && <Button variant="outline" onClick={() => { showReport('vendor-statement', { vendor: String(id) }); nav.go('report:vendor-statement') }}><ReceiptIcon />Statement</Button>}{may(user, 'edit_vendors') && <VendorEdit vendor={v} />}{may(user, 'make_orders') && <Button onClick={() => nav.go('new:order')}><PlusIcon />Make an order</Button>}</>}>
      <dl className="grid grid-cols-2 gap-4 @2xl/page:grid-cols-4">{([['Ordered so far', money(v.bought)], ['Orders', n(v.orders)], ['Different items', n(v.items.length)], ['To pay', money(v.to_pay)]] as const).map(([label, value]) => <div key={label}><dt className="text-[13px] text-muted-foreground">{label}</dt><dd className="text-2xl font-semibold tracking-tight">{value}</dd></div>)}</dl>
      <Part title="Items bought from them"><Listing id={`vendor-items:${id}`} rows={v.items} cols={BOUGHT_COLS} open={(i) => `item:${i.id}:rates`} empty="Nothing was ordered from this vendor yet." /></Part>
      <Part title="Their orders"><Listing<Order> id={`vendor-orders:${id}`} path={`orders/?vendor=${id}`} cols={orderCols(sees(user))} open={(o) => `order:${o.id}`} empty="No orders yet." /></Part>
      <HistoryPart about={`vendor:${id}`} />
    </Page>
  )}</Load>
}
