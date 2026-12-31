import { useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { call, may, useApi, type Bill, type Dashboard, type Desk, type Right, type User } from './api'
import { Button } from './components/ui/button'
import { dayGap, dayPlus, plural } from './components/ui/format'
import { ArrowRightIcon, CheckIcon, TruckIcon } from './components/ui/icons'
import { cn } from './lib/utils'
import { showList } from './listing'
import { late } from './lists'
import { Bar, Columns, Load, None, Page, Part, brief, formatDay, link, money, n, sum, useDesk, when, type Nav } from './parts'
import { buyUnit } from './units'

// The home page. The server sends only what a person may see, and every part here appears only when its figures came.

// ---------------------------------------------------------------- figures

interface Figure { label: string; value: React.ReactNode; note: string; go: () => void; alert?: boolean }
/** The figures that matter most to this person, at most six. */
function figures(user: User, d: Dashboard, nav: Nav): Figure[] {
  const out: Figure[] = [], open = (page: string, f?: Record<string, string>) => () => { if (f) showList(page, f); nav.go(page) }, watches = may(user, 'view_activity'), does = (...rights: Right[]) => watches || rights.some((x) => may(user, x))
  if (d.requests && does('make_orders', 'make_requests')) out.push({ label: 'To be ordered', value: n(d.requests.to_buy), note: d.requests.soon ? `${n(d.requests.soon)} needed within 7 days` : 'Requests that stock does not cover', go: open('indents', { status: 'to_buy' }), alert: d.requests.soon > 0 })
  if (d.orders) out.push({ label: 'Late deliveries', value: n(d.orders.late), note: `${n(d.orders.week)} more due within 7 days`, go: open('orders', { status: d.orders.late ? 'late' : 'due' }), alert: d.orders.late > 0 })
  if (d.quality && does('check_quality')) out.push({ label: 'Waiting for quality check', value: n(d.quality.waiting), note: d.quality.waiting ? (d.quality.days ? `The oldest for ${plural(d.quality.days, 'day')}` : 'All arrived today') : 'Everything is checked', go: open(may(user, 'check_quality') ? 'quality' : 'inward', may(user, 'check_quality') ? undefined : { status: 'pending' }), alert: d.quality.days > 2 })
  if (d.payments) out.push({ label: 'To pay within 7 days', value: brief(d.payments.week), note: d.payments.late ? `${brief(d.payments.late)} more is overdue` : `${brief(d.payments.all)} unpaid in all`, go: open('bills', { bills: d.payments.late ? 'late' : '7' }), alert: d.payments.late > 0 })
  if (d.orders?.month != null) out.push({ label: 'Ordered this month', value: brief(d.orders.month), note: `${brief(d.orders.last_month!)} last month`, go: open(may(user, 'view_reports') ? 'report:vendor-purchases' : 'orders') })
  if (d.stock?.value != null) out.push({ label: 'Stock value', value: brief(d.stock.value), note: d.stock.value ? `${Math.round((d.stock.reserved! / d.stock.value) * 100)}% is kept for projects` : 'Nothing in stock', go: open(may(user, 'view_reports') ? 'report:valuation' : 'items') })
  if (d.stock && does('make_requests', 'make_outward')) out.push({ label: 'Low stock', value: n(d.stock.low), note: 'Items at or below their minimum', go: open('items', { view: 'low' }), alert: d.stock.low > 0 })
  if (d.inward) out.push({ label: 'Deliveries today', value: n(d.inward.today), note: `${n(d.inward.month)} this month`, go: open('inward') })
  if (d.outward && does('make_outward')) out.push({ label: 'Given out today', value: n(d.outward.today), note: `${plural(d.outward.month, 'slip')} this month`, go: open('outward') })
  if (d.inward && does('make_inward')) out.push({ label: 'To send back', value: n(d.inward.to_return), note: 'Rejected and still here', go: open('inward', { status: 'rejected' }), alert: d.inward.to_return > 0 })
  if (d.quality) { const all = d.quality.approved + d.quality.partial + d.quality.rejected; out.push({ label: 'Checked this month', value: n(all), note: `${n(d.quality.partial + d.quality.rejected)} with something rejected`, go: open('inward') }) }
  return out.slice(0, 6)
}
const Figures = ({ of }: { of: Figure[] }) => (
  // One strip with thin lines between, because these are one glance and not six subjects.
  <ul aria-label="Figures" className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border shadow-(--elev-1) @3xl/page:grid-cols-3 @6xl/page:[grid-template-columns:repeat(var(--count),minmax(0,1fr))]" style={{ '--count': of.length } as React.CSSProperties}>
    {of.map((x) => <li key={x.label} className="bg-card"><button type="button" onClick={x.go} className="grid h-full w-full content-start px-4 py-3 text-start outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
      <span className="text-[13px] text-muted-foreground">{x.label}</span><span className={cn('mt-0.5 text-2xl font-semibold tracking-tight tabular-nums', x.alert && 'text-destructive')}>{x.value}</span><span className="text-xs text-muted-foreground">{x.note}</span></button></li>)}
  </ul>
)

// ---------------------------------------------------------------- what waits

type Area = 'Purchase' | 'Store' | 'Quality' | 'Payments'
interface Job { area: Area; title: string; note: string; verb: string; to: string; level: 'danger' | 'warning' | 'info' }
const ACTS: Right[] = ['make_requests', 'make_orders', 'approve_orders', 'record_payments', 'make_inward', 'make_outward', 'make_counts', 'approve_counts', 'check_quality', 'edit_items']
const areaOf = (kind: string): Area => (/Payment|Invoice/.test(kind) ? 'Payments' : /inspection/.test(kind) ? 'Quality' : /Rejected|count|Unidentified|Excess/.test(kind) ? 'Store' : 'Purchase')
/** Everything this person can do something about, as a sentence and a button. Who only watches sees the alerts themselves. */
function jobs(user: User, desk: Desk): Job[] {
  const orders = may(user, 'make_orders'), receives = may(user, 'make_inward'), pays = may(user, 'record_payments'), out: Job[] = []
  if (!ACTS.some((x) => may(user, x))) return desk.alerts.map((a) => ({ area: areaOf(a.kind), title: `${a.kind}: ${a.title}`, note: a.note, verb: 'Open', to: a.link, level: a.level }))
  if (orders) for (const i of desk.to_buy ?? []) out.push({ area: 'Purchase', title: `${n(i.to_order)} ${buyUnit(i.item)} of ${i.item.description} is not ordered yet`, note: `Needed for ${i.project?.code ?? 'general stock'}, ${i.number}`, verb: 'Order now', to: `new:order:${i.id}`, level: 'warning' })
  if (receives) for (const d of desk.deliveries ?? []) { const gap = dayGap(desk.today, d.expected_on); if (gap <= 3) out.push({ area: 'Store', title: `${d.items} is ${gap < 0 ? 'late' : 'due'} from ${d.vendor}`, note: `${d.number}, ${gap < 0 ? 'was expected' : 'expected'} ${formatDay(d.expected_on)}. Press the button when it arrives`, verb: 'Enter inward', to: `receive:${d.id}`, level: gap < 0 ? 'danger' : 'info' }) }
  for (const a of desk.alerts) {
    const add = (on: boolean, title: string, verb: string, to = a.link, level = a.level) => { if (on) out.push({ area: areaOf(a.kind), title, note: a.note, verb, to, level }) }
    switch (a.kind) {
      case 'Waiting for inspection': add(may(user, 'check_quality'), `${a.title} needs a quality check`, 'Check now'); break
      case 'Rejected material in store': add(receives, `${a.title} was rejected and is still here`, 'Return it'); break
      case 'Order waits for approval': add(may(user, 'approve_orders'), `${a.title} waits for your approval`, 'Approve'); break
      case 'Stock count to authorise': add(may(user, 'approve_counts'), `Stock count of ${a.title} does not match`, 'Decide'); break
      case 'Delivery overdue': add(orders && !receives, `${a.title} is late`, 'Open order'); break
      case 'Low stock': add(may(user, 'make_requests'), `${a.title} is running low`, 'Buy more', `new:indent:${a.link.split(':')[1]}`, 'info'); break
      case 'Unidentified stock': add(may(user, 'edit_items'), `${a.title} has no proper Item Code`, 'Give a code'); break
      case 'Invoice awaited': add(pays, `Invoice from ${a.title} is missing`, 'Add invoice'); break
      case 'Excess stock': add(orders, `There is too much ${a.title}`, 'Open'); break
      default: add(pays, `${a.kind}: ${a.title}`, 'Open bill')
    }
  }
  const order = { danger: 0, warning: 1, info: 2 }
  return out.sort((a, b) => order[a.level] - order[b.level])
}
function Waiting({ desk, nav }: { desk: Desk; nav: Nav }) {
  const { user } = useDesk(), [area, setArea] = React.useState<Area>(), [all, setAll] = React.useState(false), every = jobs(user, desk), areas = [...new Set(every.map((j) => j.area))].sort(), mine = area ? every.filter((j) => j.area === area) : every, shown = all ? mine : mine.slice(0, 8)
  return (
    <Part title={ACTS.some((x) => may(user, x)) ? 'Waiting for you' : 'Needs attention'} more={every.length ? n(every.length) : undefined}>
      {every.length === 0 ? <div className="grid justify-items-center gap-2 py-8 text-center"><span className="grid size-11 place-items-center rounded-full bg-success/10 text-success [&_svg]:size-5"><CheckIcon /></span><p className="text-sm font-medium">Nothing is waiting</p><p className="text-[13px] text-muted-foreground">New work appears here by itself.</p></div> : <div className="-m-4">
        {areas.length > 1 && <div role="group" aria-label="Show" className="flex gap-1 overflow-x-auto border-b px-2 [scrollbar-width:none]">{[undefined, ...areas].map((x) => <button key={x ?? 'all'} type="button" aria-pressed={x === area} onClick={() => { setArea(x); setAll(false) }} className={cn('relative flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-[13px] whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', x === area ? 'font-semibold text-accent-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary' : 'text-muted-foreground hover:text-foreground')}>{x ?? 'All'}<span className={cn('min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold tabular-nums', x === area ? 'bg-accent' : 'bg-secondary')}>{n(x ? every.filter((j) => j.area === x).length : every.length)}</span></button>)}</div>}
        <ul>{shown.map((j, i) => <li key={`${j.to}${i}`} className="flex items-center gap-3 border-t px-4 py-1.5 first:border-0"><span aria-hidden className={cn('size-2 shrink-0 rounded-full', { danger: 'bg-destructive', warning: 'bg-warning', info: 'bg-foreground/25' }[j.level])} /><span className="min-w-0 flex-1"><span className="block text-[13px] font-medium @2xl/page:truncate">{j.title}</span><span className="block text-xs text-muted-foreground @2xl/page:truncate">{j.note}</span></span><Button size="sm" variant="outline" className="min-w-26" onClick={() => nav.go(j.to)}>{j.verb}</Button></li>)}</ul>
        {mine.length > 8 && <div className="border-t px-2 py-1"><Button variant="ghost" size="sm" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${n(mine.length)}`}</Button></div>}</div>}
    </Part>
  )
}

// ---------------------------------------------------------------- pictures

/** Two weeks: money due to vendors above the days, deliveries expected below them. */
function Fortnight({ desk, nav }: { desk: Desk; nav: Nav }) {
  const at = (day: string | null, d: string) => day != null && (d === desk.today ? day <= d : day === d)
  const days = Array.from({ length: 14 }, (_, i) => dayPlus(desk.today, i)).map((day) => ({ day, bills: (desk.bills ?? []).filter((b) => at(b.due_on, day)), trucks: desk.deliveries!.filter((d) => at(d.expected_on, day)) }))
  const total = (list: Bill[]) => sum(list.map((b) => b.outstanding)), high = Math.max(1, ...days.map((d) => total(d.bills)))
  return (
    <div className="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
      <ol className="grid min-w-[38rem] grid-cols-14 gap-1">{days.map(({ day, bills, trucks }) => { const first = day === desk.today, due = total(bills); return (
        <li key={day} className="flex min-w-0 flex-col items-stretch">
          {desk.bills && <span className="flex h-20 flex-col justify-end">{due > 0 && <><span className="mb-1 truncate text-center text-[11px] font-medium tabular-nums">{brief(due)}</span><button type="button" title={bills.map((b) => b.vendor).join(', ')} aria-label={`${money(due)} due ${first ? 'by today' : formatDay(day)}`} onClick={() => nav.go(bills.length === 1 ? `grn:${bills[0]!.id}` : 'bills')} className={cn('min-h-2 rounded-t outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', first ? 'bg-primary hover:bg-primary/85' : 'bg-primary/30 hover:bg-primary/50')} style={{ height: `${(due / high) * 72}%` }} /></>}</span>}
          <span className={cn('my-1.5 rounded py-1 text-center text-[11px] leading-4', first ? 'bg-foreground font-medium text-background' : 'text-muted-foreground')}>{first ? 'Today' : formatDay(day, { weekday: 'short' })}<br />{formatDay(day, { day: 'numeric' })}</span>
          <span className="grid content-start gap-1">{trucks.slice(0, 3).map((t) => { const over = t.expected_on < desk.today; return <button key={t.id} type="button" title={`${t.number}, ${t.vendor}`} aria-label={`${t.number} from ${t.vendor}, ${late(t.expected_on, desk.today)}`} onClick={() => nav.go(`order:${t.id}`)} className={cn('grid h-6 place-items-center rounded outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', over ? 'bg-destructive/12 text-destructive hover:bg-destructive/20' : 'bg-success/12 text-success hover:bg-success/20')}><TruckIcon className="size-3.5" /></button> })}
            {trucks.length > 3 && <button type="button" onClick={() => { showList('orders', { status: 'due' }); nav.go('orders') }} className="h-5 rounded text-[11px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">and {trucks.length - 3}</button>}</span>
        </li>
      ) })}</ol>
      <p className="mt-3 text-xs text-muted-foreground">{desk.bills && 'Bars: money due to vendors. '}Trucks: deliveries expected, <span className="font-medium text-destructive">red</span> when late. Click one to open it.</p>
    </div>
  )
}

/** Bought against used, month by month. The figures stand on the columns, so nothing has to be guessed from their height. */
function Months({ of }: { of: NonNullable<Dashboard['months']> }) {
  const high = Math.max(1, ...of.flatMap((m) => [m.bought, m.used])), column = (value: number, tone: string, what: string, month: string) => <span className="flex min-w-0 flex-1 flex-col justify-end" title={`${what} in ${month}: ${money(value)}`}><span className="mb-0.5 text-center text-[10px] whitespace-nowrap text-muted-foreground tabular-nums">{value > 0 ? brief(value) : ''}</span><span className={cn('rounded-t', tone)} style={{ height: value > 0 ? `max(2px, ${(value / high) * 82}%)` : 0 }} /></span>
  return <figure><figcaption className="mb-2 flex gap-4 text-xs text-muted-foreground"><span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm bg-primary" />Bought</span><span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm bg-foreground/35" />Used by projects</span></figcaption>
    <ol className="grid grid-cols-6 gap-2 @2xl/page:gap-5">{of.map((m) => { const name = formatDay(m.month, { month: 'long', year: 'numeric' }); return <li key={m.month}><span className="flex h-36 items-stretch gap-1 border-b">{column(m.bought, 'bg-primary', 'Bought', name)}{column(m.used, 'bg-foreground/35', 'Used', name)}</span><span className="mt-1 block text-center text-xs text-muted-foreground">{formatDay(m.month, { month: 'short' })}</span></li> })}</ol></figure>
}

const Quality = ({ of: q }: { of: NonNullable<Dashboard['quality']> }) => { const parts = [['Approved', q.approved, 'bg-success'], ['Partly approved', q.partial, 'bg-warning'], ['Rejected', q.rejected, 'bg-destructive']] as const, all = sum(parts.map((p) => p[1])); return all === 0 ? <None>Nothing was checked this month yet.</None> : <>
  <span aria-hidden className="flex h-3 gap-0.5 overflow-hidden rounded-full">{parts.map(([name, value, tone]) => value > 0 && <span key={name} className={tone} style={{ width: `${(value / all) * 100}%` }} />)}</span>
  <dl className="mt-3 grid grid-cols-3 gap-3">{parts.map(([name, value, tone]) => <div key={name}><dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><span aria-hidden className={cn('size-2 shrink-0 rounded-full', tone)} />{name}</dt><dd className="text-lg font-semibold tabular-nums">{n(value)}<span className="ms-1.5 text-xs font-normal text-muted-foreground">{Math.round((value / all) * 100)}%</span></dd></div>)}</dl></> }

const More = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => <button type="button" onClick={onClick} className={cn(link, 'inline-flex items-center gap-1 text-xs')}>{children}<ArrowRightIcon className="size-3" /></button>

// ---------------------------------------------------------------- the page

const QUICK: [Right, string, string][] = [['make_requests', 'Buy material', 'new:indent'], ['make_orders', 'Make an order', 'new:order'], ['make_inward', 'New inward', 'new:inward'], ['make_outward', 'New outward', 'new:issue'], ['check_quality', 'Quality check', 'quality'], ['make_counts', 'Count stock', 'new:count'], ['view_reports', 'Reports', 'reports']]
export function Home({ nav }: { nav: Nav }) {
  const { user } = useDesk(), desk = useApi<Desk>('desk/'), board = useQuery({ queryKey: ['dashboard/'], queryFn: () => call<Dashboard>('GET', 'dashboard/'), refetchInterval: 120_000 })
  return <Load query={desk}>{(k) => <Load query={board}>{(d) => { const top = figures(user, d, nav), list = (page: string, f: Record<string, string>) => () => { showList(page, f); nav.go(page) }; return (
    <Page title={`Good ${d.hour < 12 ? 'morning' : d.hour < 17 ? 'afternoon' : 'evening'}, ${user.first_name || user.username}`} facts={`${formatDay(d.today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}. ${user.title}`}
      act={QUICK.filter(([right]) => may(user, right)).slice(0, 4).map(([, label, to]) => <Button key={to} variant="outline" onClick={() => nav.go(to)}>{label}</Button>)}>
      {top.length > 0 && <Figures of={top} />}
      {!user.may.length && <None>You have no permissions yet. Ask the administrator to put you in a group.</None>}
      {user.may.length > 0 && <Columns side={<>
        {d.ready && d.ready.length > 0 && <Part title="Ready to give out"><ul className="-m-4">{d.ready.map((p) => <li key={p.id} className="flex items-center gap-3 border-t px-4 py-2 first:border-0"><span className="min-w-0 flex-1"><span className="block text-[13px] font-medium">{p.code}, {p.name}</span><span className="block truncate text-xs text-muted-foreground" title={p.materials.join(', ')}>{p.materials.join(', ')}</span></span><Button size="sm" variant="outline" onClick={() => nav.go(`new:issue::${p.id}`)}>Give out</Button></li>)}</ul></Part>}
        {d.low && d.low.length > 0 && <Part title="Low stock" more={<More onClick={list('items', { view: 'low' })}>All {n(d.stock!.low)}</More>}><ul className="-m-4">{d.low.map((i) => <li key={i.id} className="border-t first:border-0"><button type="button" onClick={() => nav.go(`item:${i.id}`)} className="block w-full px-4 py-2 text-start outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"><span className="flex justify-between gap-3 text-[13px]"><span className="truncate font-medium">{i.description}</span><span className="whitespace-nowrap tabular-nums"><b className="font-semibold">{n(i.available)}</b> <span className="text-muted-foreground">of {n(i.min_level)} {i.uom}</span></span></span><span className="mt-1.5 flex"><Bar done={i.available / i.min_level} tone={i.available <= 0 ? 'bg-destructive' : 'bg-warning'} /></span>{i.on_order > 0 && <span className="mt-1 block text-xs text-muted-foreground">{n(i.on_order)} {i.uom} is on order</span>}</button></li>)}</ul></Part>}
        {d.vendors && d.vendors.length > 0 && <Part title="Most ordered from, last 90 days"><ul className="-m-4">{d.vendors.map((v) => <li key={v.id} className="border-t first:border-0"><button type="button" onClick={() => nav.go(`vendor:${v.id}`)} className="block w-full px-4 py-2 text-start outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"><span className="flex justify-between gap-3 text-[13px]"><span className="truncate font-medium">{v.name}</span><span className="font-semibold tabular-nums">{brief(v.value)}</span></span><span className="mt-1.5 flex"><Bar done={v.value / d.vendors![0]!.value} /></span><span className="mt-1 block text-xs text-muted-foreground">{plural(v.orders, 'order')}</span></button></li>)}</ul></Part>}
        <Part title={d.latest.everyone ? 'Latest entries' : 'Your latest entries'} more={d.latest.everyone && may(user, 'view_reports') ? <More onClick={() => nav.go('report:activity')}>All</More> : undefined}>{d.latest.rows.length === 0 ? <None>What you enter appears here.</None> : <ol className="-m-4">{d.latest.rows.map((a) => { const body = <><span className="flex justify-between gap-3 text-[13px]"><span className="truncate font-medium">{a.action}</span><span className="text-xs whitespace-nowrap text-muted-foreground">{when(a.at)}</span></span><span className="block truncate text-xs text-muted-foreground" title={a.detail}>{d.latest.everyone && `${a.user}: `}{a.detail}</span></>; return <li key={a.id} className="border-t first:border-0">{a.about[0] ? <button type="button" onClick={() => nav.go(a.about[0]!)} className="block w-full px-4 py-1.5 text-start outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">{body}</button> : <div className="px-4 py-1.5">{body}</div>}</li> })}</ol>}</Part>
      </>}>
        <Waiting desk={k} nav={nav} />
        {k.deliveries && <Part title={k.bills ? 'Payments and deliveries, next 14 days' : 'Deliveries, next 14 days'}><Fortnight desk={k} nav={nav} /></Part>}
        {d.months && <Part title="Bought and used, last 6 months"><Months of={d.months} /></Part>}
        {d.quality && <Part title="Quality this month" more={d.quality.waiting ? `${n(d.quality.waiting)} still waiting` : undefined}><Quality of={d.quality} /></Part>}
      </Columns>}
    </Page>
  ) }}</Load>}</Load>
}
