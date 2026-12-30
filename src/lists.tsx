import * as React from 'react'

import { can, send, useApi, type Bill, type Count, type Desk, type Grn, type Indent, type Item, type Order, type Project, type User, type Vendor, type Done, type InwardRow, type Movement } from './api'
import { Avatar } from './components/ui/avatar'
import { Badge } from './components/ui/badge'
import { Button } from './components/ui/button'
import { dayGap, dayPlus, plural } from './components/ui/format'
import { BarChartIcon, BoxIcon, ClipboardCheckIcon, ClipboardListIcon, PlusIcon, ReceiptIcon, SendIcon, ShoppingBagIcon, TruckIcon } from './components/ui/icons'
import { Kbd } from './components/ui/kbd'
import { toast } from './components/ui/toast'
import { KEYS } from './frame'
import { cn } from './lib/utils'
import { Dash, Lines, Listing, Pair, Two, type Col } from './listing'
import { Bar, FormButton, Load, None, Note, Page, Part, Todo, brief, formatDay, money, n, sum, today, useDesk, useItems, when, type FieldSpec, type Nav, type Values } from './parts'

type Tone = 'default' | 'success' | 'warning' | 'danger' | 'info'
export const orderTone = (o: Order): Tone => (o.status === 'awaiting' ? 'warning' : o.status === 'cancelled' ? 'danger' : o.status === 'open' && o.due > 0 ? 'info' : 'success')
export const lineTone = { pending: 'warning', approved: 'success', partial: 'warning', rejected: 'danger' } as const
export const late = (day: string, today: string) => { const d = dayGap(today, day); return d < 0 ? `${plural(-d, 'day')} late` : d === 0 ? 'today' : d === 1 ? 'tomorrow' : formatDay(day) }

// ---------------------------------------------------------------- today

const TILES: Record<string, { title: string; note: string; to: string; icon: React.ReactNode }> = {
  stock: { title: 'Check stock', note: 'See what you have and what is free to use', to: 'items', icon: <BoxIcon /> },
  buy: { title: 'Buy material', note: 'Ask for material. Stock is checked first', to: 'new:indent', icon: <ShoppingBagIcon /> },
  inward: { title: 'Inward', note: 'A vendor has delivered material', to: 'new:inward', icon: <TruckIcon /> },
  outward: { title: 'Outward', note: 'Give material to a project', to: 'new:issue', icon: <SendIcon /> },
  quality: { title: 'Quality check', note: 'Approve or reject material that arrived', to: 'quality', icon: <ClipboardCheckIcon /> },
  count: { title: 'Count stock', note: 'Match the shelf with the system', to: 'new:count', icon: <ClipboardListIcon /> },
  orders: { title: 'See orders', note: 'What is ordered and when it comes', to: 'orders', icon: <ClipboardListIcon /> },
  bills: { title: 'Vendor payments', note: 'What is due, and to whom', to: 'bills', icon: <ReceiptIcon /> },
  reports: { title: 'Reports', note: 'Stock value, purchases and usage', to: 'reports', icon: <BarChartIcon /> },
}
const HOME: Record<User['role'], string[]> = {
  admin: ['stock', 'buy', 'inward', 'outward'], purchase: ['stock', 'buy', 'orders', 'bills'], store: ['inward', 'outward', 'stock', 'count'], quality: ['quality', 'stock'], management: ['stock', 'orders', 'bills', 'reports'],
}
interface Job { title: string; note: string; verb: string; to: string; level: 'danger' | 'warning' | 'info' }
/** Everything this person can do something about, as a sentence and a button. */
function jobs(user: User, desk: Desk): Job[] {
  const buyer = can(user, 'purchase'), keeper = can(user, 'store'), out: Job[] = []
  if (user.role === 'management') return desk.alerts.map((a) => ({ title: `${a.kind}: ${a.title}`, note: a.note, verb: 'Open', to: a.link, level: a.level }))
  if (buyer) for (const i of desk.to_buy ?? []) out.push({ title: `${n(i.to_buy)} ${i.item.uom} of ${i.item.description} is not ordered yet`, note: `Needed for ${i.project?.code ?? 'general stock'}, ${i.number}`, verb: 'Order now', to: `new:order:${i.id}`, level: 'warning' })
  if (keeper) for (const d of desk.deliveries ?? []) { const gap = dayGap(desk.today, d.expected_on); if (gap <= 3) out.push({ title: `${d.items} is ${gap < 0 ? 'late' : 'due'} from ${d.vendor}`, note: `${d.number}, ${gap < 0 ? 'was expected' : 'expected'} ${formatDay(d.expected_on)}. Press the button when it arrives`, verb: 'Enter inward', to: `receive:${d.id}`, level: gap < 0 ? 'danger' : 'info' }) }
  for (const a of desk.alerts) {
    const add = (on: boolean, title: string, verb: string, to = a.link, level = a.level) => { if (on) out.push({ title, note: a.note, verb, to, level }) }
    switch (a.kind) {
      case 'Waiting for inspection': add(can(user, 'quality'), `${a.title} needs a quality check`, 'Check now'); break
      case 'Rejected material in store': add(keeper, `${a.title} was rejected and is still here`, 'Return it'); break
      case 'Order waits for approval': add(user.can_approve_po, `${a.title} waits for your approval`, 'Approve'); break
      case 'Stock count to authorise': add(user.can_authorise_adjustment, `Stock count of ${a.title} does not match`, 'Decide'); break
      case 'Delivery overdue': add(buyer && !keeper, `${a.title} is late`, 'Open order'); break
      case 'Low stock': add(buyer, `${a.title} is running low`, 'Buy more', `new:indent:${a.link.split(':')[1]}`, 'info'); break
      case 'Unidentified stock': add(user.role === 'admin', `${a.title} has no proper Item Code`, 'Give a code'); break
      case 'Invoice awaited': add(buyer, `Invoice from ${a.title} is missing`, 'Add invoice'); break
      case 'Excess stock': add(buyer, `There is too much ${a.title}`, 'Open'); break
      default: add(buyer, `${a.kind}: ${a.title}`, 'Open bill')
    }
  }
  const order = { danger: 0, warning: 1, info: 2 }
  return out.sort((a, b) => order[a.level] - order[b.level])
}

export function Home({ nav }: { nav: Nav }) {
  const { user } = useDesk(), [all, setAll] = React.useState(false)
  return <Load query={useApi<Desk>('desk/')}>{(desk) => {
    const todo = jobs(user, desk), shown = all ? todo : todo.slice(0, 6)
    return (
      <Page title={user.role === 'management' ? 'What do you want to see?' : 'What do you want to do?'} facts={`Hello ${user.first_name || user.username}, it is ${formatDay(desk.today, { weekday: 'long', day: 'numeric', month: 'long' })}.`}>
        <div className="grid grid-cols-1 gap-3 @md/page:grid-cols-2 @4xl/page:grid-cols-4">{HOME[user.role].map((k) => { const t = TILES[k]!; return (
          <button key={k} type="button" onClick={() => nav.go(t.to)} className="flex items-center gap-4 rounded-lg border bg-card p-5 text-start shadow-(--elev-1) outline-none transition-colors hover:border-primary hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
            <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground [&_svg]:size-6">{t.icon}</span>
            <span className="min-w-0"><span className="block text-lg font-semibold tracking-tight">{t.title}</span><span className="block text-[13px] text-muted-foreground">{t.note}</span></span>
          </button>
        ) })}</div>
        <Part title={user.role === 'management' ? 'Needs attention' : 'Waiting for you'} more={todo.length || undefined}>{todo.length === 0 ? <None>Nothing is waiting. You are up to date.</None> : <>
          <ul className="-mx-3 -mt-3">{shown.map((j, i) => <Todo key={i} title={j.title} note={j.note} verb={j.verb} tone={{ danger: 'bg-destructive', warning: 'bg-warning', info: 'bg-foreground/25' }[j.level]} onClick={() => nav.go(j.to)} />)}</ul>
          {todo.length > 6 && <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${todo.length}`}</Button>}</>}</Part>
        {user.role === 'management' && <Overview desk={desk} nav={nav} />}
      </Page>
    )
  }}</Load>
}
/** The figures: for Management on their home page, for others on top of Reports. */
export const Overview = ({ desk, nav }: { desk: Desk; nav: Nav }) => <>
  {desk.totals && <Totals totals={desk.totals} nav={nav} />}
  {desk.deliveries && <Part title={desk.bills ? 'Payments and deliveries, next 14 days' : 'Deliveries, next 14 days'}><Fortnight desk={desk} nav={nav} /></Part>}
</>

const HOW: [string, string, string][] = [
  ['Asked', 'Purchase', 'Press Buy material and say what you need. The system looks in stock first and tells you how much is missing.'],
  ['Ordered', 'Purchase', 'Send a Purchase Order to a vendor for the missing quantity only.'],
  ['Inward', 'Store', 'When the vendor delivers, press Inward, find the order and enter what arrived. This makes the GRN.'],
  ['Quality', 'Quality', 'Approve or reject what arrived. Only approved material can be used.'],
  ['Outward', 'Store', 'Give the material to the project. Stock goes down.'],
]
const WORDS: [string, string][] = [
  ['Indent', 'A request for material, made before anything is ordered.'], ['Purchase Order (PO)', 'The order sent to a vendor.'], ['Inward', 'Material coming into the store.'], ['GRN', 'Goods Received Note. The receipt the system makes for each inward.'],
  ['Outward', 'Material going out of the store to a project.'], ['Free', 'In stock, and anyone can use it. Reports call it available.'], ['Reserved', 'In stock, but kept for one project.'], ['On order', 'Ordered, but not here yet.'], ['Item Code', 'The one code each material has, so it is never listed twice.'],
]
export const Help = () => (
  <Page title="How it works" note="Before anyone buys material, the system checks whether you already have it.">
    <Part title="The five steps"><ol className="grid gap-3 @4xl/page:grid-cols-5">{HOW.map(([name, who, text], i) => <li key={name} className="rounded-lg bg-secondary p-4"><span className="grid size-7 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{i + 1}</span><p className="mt-3 font-semibold">{name}</p><p className="text-xs text-muted-foreground">Done by {who}</p><p className="mt-2 text-[13px]">{text}</p></li>)}</ol>
      <p className="mt-3 text-sm text-muted-foreground">Every request, order and inward shows these steps at the top, with a button for the next one.</p></Part>
    <Part title="Words used here"><dl className="-mt-4.25 -mb-4 grid gap-x-10 @3xl/page:grid-cols-2">{WORDS.map(([word, text]) => <div key={word} className="border-t py-3"><dt className="text-sm font-semibold">{word}</dt><dd className="text-[13px] text-muted-foreground">{text}</dd></div>)}</dl></Part>
    <Part title="Keyboard"><div className="grid gap-x-10 gap-y-4 @3xl/page:grid-cols-3">{KEYS.map((g) => <section key={g.title}><h3 className="text-sm font-semibold">{g.title}</h3><ul className="mt-1">{g.items.map((k) => <li key={k.label} className="flex items-center justify-between gap-3 border-t py-1.5 text-[13px] first:border-0">{k.label}<span className="flex gap-1">{k.keys.map((x) => <Kbd key={x} className="w-auto">{x}</Kbd>)}</span></li>)}</ul></section>)}</div></Part>
  </Page>
)

/** Two weeks: money due to vendors above the days, deliveries expected below them. */
function Fortnight({ desk, nav }: { desk: Desk; nav: Nav }) {
  const at = (day: string | null, d: string) => day != null && (d === desk.today ? day <= d : day === d)
  const days = Array.from({ length: 14 }, (_, i) => dayPlus(desk.today, i)).map((day) => ({ day, bills: (desk.bills ?? []).filter((b) => at(b.due_on, day)), trucks: desk.deliveries!.filter((d) => at(d.expected_on, day)) }))
  const total = (list: Bill[]) => sum(list.map((b) => b.outstanding)), high = Math.max(1, ...days.map((d) => total(d.bills)))
  return (
    <section aria-label="The next two weeks" className="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
      <ol className="grid min-w-[40rem] grid-cols-14 gap-1">{days.map(({ day, bills, trucks }) => { const first = day === desk.today, due = total(bills); return (
        <li key={day} className="flex min-w-0 flex-col items-stretch">
          {desk.bills && <span className="flex h-24 flex-col justify-end">{due > 0 && <><span className="mb-1 truncate text-center text-[11px] font-medium tabular-nums">{brief(due)}</span><button type="button" title={bills.map((b) => b.vendor).join(', ')} aria-label={`${money(due)} due ${first ? 'by today' : formatDay(day)}`} onClick={() => nav.go(bills.length === 1 ? `grn:${bills[0]!.id}` : 'bills')} className={cn('min-h-2 rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', first ? 'bg-primary hover:bg-primary/85' : 'bg-primary/25 hover:bg-primary/45')} style={{ height: `${(due / high) * 72}%` }} /></>}</span>}
          <span className={cn('my-1.5 rounded-lg py-1 text-center text-[11px] leading-4', first ? 'bg-foreground font-medium text-background' : 'text-muted-foreground')}>{first ? 'Today' : formatDay(day, { weekday: 'short' })}<br />{formatDay(day, { day: 'numeric' })}</span>
          <span className="grid content-start gap-1">{trucks.map((t) => { const over = t.expected_on < desk.today; return <button key={t.id} type="button" title={`${t.number}, ${t.vendor}`} aria-label={`${t.number} from ${t.vendor}, ${late(t.expected_on, desk.today)}`} onClick={() => nav.go(`order:${t.id}`)} className={cn('grid h-7 place-items-center rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', over ? 'bg-destructive/12 text-destructive hover:bg-destructive/20' : 'bg-success/12 text-success hover:bg-success/20')}><TruckIcon className="size-3.5" /></button> })}</span>
        </li>
      ) })}</ol>
      <p className="mt-3 text-xs text-muted-foreground">{desk.bills && 'Blue bars: money to pay vendors. '}Trucks: deliveries expected, <span className="text-destructive">red</span> when late. Click one to open it.</p>
    </section>
  )
}

function Totals({ totals: t, nav }: { totals: NonNullable<Desk['totals']>; nav: Nav }) {
  const high = Math.max(1, ...t.months.flatMap((m) => [m.bought, m.used]))
  const tiles: [string, string, string, string][] = [
    ['Stock value', brief(t.value), `${plural(t.items, 'item')} in stock`, 'report:valuation'],
    ['Reserved for projects', brief(t.reserved_value), `${Math.round((t.reserved_value / (t.value || 1)) * 100)}% of the value`, 'report:availability'],
    ['Not moving', brief(t.idle_value), `${plural(t.idle_items, 'item')} idle`, 'report:slow-moving'],
    ['Bought despite a warning', String(t.overrides), 'in the last 30 days', 'report:warnings'],
  ]
  return (
    <>
      <div className="grid grid-cols-2 gap-2 @3xl/page:grid-cols-4">{tiles.map(([label, value, note, to]) => <button key={label} type="button" onClick={() => nav.go(to)} className="rounded-lg border bg-card px-4 py-3 text-start outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"><span className="block text-[13px] text-muted-foreground">{label}</span><span className="mt-1 block text-2xl font-semibold tracking-tight tabular-nums">{value}</span><span className="block text-xs text-muted-foreground">{note}</span></button>)}</div>
      {t.months.length > 0 && <Part title="Bought and used by month" more={<><span className="text-primary">Bought</span> and used</>}><ul className="grid gap-3 pt-1">{t.months.map((m) => <li key={m.month} className="grid grid-cols-[3rem_minmax(0,1fr)_4.5rem] items-center gap-x-3 gap-y-1 text-xs tabular-nums"><span className="row-span-2 text-muted-foreground">{formatDay(m.month, { month: 'short', year: '2-digit' })}</span><Bar done={m.bought / high} /><span className="text-end font-medium">{brief(m.bought)}</span><Bar done={m.used / high} tone="bg-foreground/50" /><span className="text-end text-muted-foreground">{brief(m.used)}</span></li>)}</ul></Part>}
    </>
  )
}

// ---------------------------------------------------------------- stock

const STOCK_VIEWS = [['low', 'At or below minimum', 'alert'], ['zero', 'Nothing in stock'], ['excess', 'Above maximum'], ['unidentified', 'Not identified']] as const
export const itemFields: FieldSpec[] = [
  { name: 'code', label: 'Item Code' }, { name: 'description', label: 'Description' }, { name: 'specification', label: 'Specification', optional: true },
  { name: 'uom', label: 'Unit', hint: 'For example kg, nos, mtr. It cannot change once the item has stock.' },
  { name: 'min_level', label: 'Minimum level', type: 'qty', hint: 'Purchase is alerted at this level. 0 means no alert.' }, { name: 'max_level', label: 'Maximum level', type: 'qty', hint: '0 means no limit.' },
  { name: 'unidentified', label: 'Not identified yet, give it a proper code later', type: 'check' },
]

const low = (i: Item) => i.min_level > 0 && i.available <= i.min_level, excess = (i: Item) => i.max_level > 0 && i.usable > i.max_level
const itemState = (i: Item): [string, Tone] => (!i.active ? ['Not active', 'default'] : i.unidentified ? ['Not identified', 'info'] : low(i) ? ['Low', 'warning'] : excess(i) ? ['Too much', 'info'] : ['OK', 'success'])
const qty = (value: number, tone?: string) => (value ? <span className={tone}>{n(value)}</span> : <Dash />)
const words = (text: string) => (text ? <span className="block max-w-56 truncate" title={text}>{text}</span> : <Dash />)
const day = (d: string | null | undefined) => (d ? formatDay(d, { day: 'numeric', month: 'short', year: 'numeric' }) : <Dash />)

const ITEM_COLS: Col<Item>[] = [
  { head: 'Item Code', value: (i) => i.code, cell: (i) => i.code }, { head: 'Material', value: (i) => i.description, cell: (i) => <Two title={i.description} note={i.specification} /> },
  { head: 'In stock', value: (i) => i.usable, end: true, cell: (i) => `${n(i.usable)} ${i.uom}` }, { head: 'Reserved', value: (i) => i.reserved, end: true, cell: (i) => qty(i.reserved) },
  { head: 'Free', value: (i) => i.available, end: true, cell: (i) => <b className={cn('font-semibold', i.available < 0 && 'text-destructive')}>{n(i.available)}</b> },
  { head: 'On order', value: (i) => i.on_order, end: true, cell: (i) => qty(i.on_order) }, { head: 'In check', value: (i) => i.pending, end: true, cell: (i) => qty(i.pending, 'text-warning') },
  { head: 'Rejected', value: (i) => i.rejected, end: true, cell: (i) => qty(i.rejected, 'text-destructive') }, { head: 'Minimum', value: (i) => i.min_level, end: true, cell: (i) => qty(i.min_level) }, { head: 'Maximum', off: true, value: (i) => i.max_level, end: true, cell: (i) => qty(i.max_level) },
]
const VALUE_COL: Col<Item> = { head: 'Value', value: (i) => i.usable * (i.average_cost ?? 0), end: true, cell: (i) => money(i.usable * i.average_cost!) }
const STATE_COL: Col<Item> = { head: 'Status', value: (i) => itemState(i)[0], cell: (i) => { const [label, tone] = itemState(i); return <Badge variant={tone}>{label}</Badge> } }
const COST_COL: Col<Item> = { head: 'Average cost', off: true, value: (i) => i.average_cost ?? 0, end: true, cell: (i) => money(i.average_cost!) }
const PRICED = [...ITEM_COLS, COST_COL, VALUE_COL, STATE_COL], UNPRICED = [...ITEM_COLS, STATE_COL]
const itemWords = (i: Item) => `${i.code} ${i.description} ${i.specification}`
const itemKeep = (i: Item, f: Record<string, string>) => (f.view === 'low' ? low(i) : f.view === 'excess' ? excess(i) : f.view === 'unidentified' ? i.unidentified : f.view === 'zero' ? i.usable === 0 : true)
export function Items({ nav }: { nav: Nav }) {
  const { user } = useDesk()
  return <Load query={useItems()}>{(items) => (
    <Page fill title="Stock" note="Free means anyone can use it. Reserved means it is kept for a project." act={user.role === 'admin' && <NewItem nav={nav} />}>
      <Listing id="items" rows={items} cols={items.some((i) => i.average_cost != null) ? PRICED : UNPRICED} find="Item Code or material" look={itemWords} keep={itemKeep} filters={[{ name: 'view', label: 'All', options: STOCK_VIEWS }]} open={(i) => `item:${i.id}`} empty="No items yet. The administrator adds them." />
    </Page>
  )}</Load>
}
export const itemBody = (v: Values) => ({ ...v, min_level: v.min_level || 0, max_level: v.max_level || 0 })
function NewItem({ nav }: { nav: Nav }) {
  const [similar, setSimilar] = React.useState<{ text: string; list: Item[] }>()
  return <FormButton label="New item" icon={<PlusIcon />} variant="primary" title="New Item Code" initial={{ min_level: '0', max_level: '0' }} button="Create item"
    fields={itemFields}
    aside={(v) => similar?.text === v.description && <Note><p className="font-medium">Similar items already exist:</p><ul className="mt-1">{similar.list.map((i) => <li key={i.id}>{i.code}, {i.description}</li>)}</ul><p className="mt-1">Press Create item again only if this is a different material.</p></Note>}
    onSubmit={async (v) => {
      const reply = await send<Item & { similar?: Item[] }>('POST', 'items/', { ...itemBody(v), confirm_similar: similar?.text === v.description })
      if (reply.similar) { setSimilar({ text: v.description as string, list: reply.similar }); throw new Error('Check the similar items first.') }
      toast.success(`${reply.code} created`); nav.go(`item:${reply.id}`)
    }} />
}

// ---------------------------------------------------------------- purchase

const INDENT_STATE: Record<Indent['status'], [string, Tone]> = { to_buy: ['To be ordered', 'warning'], covered: ['Covered', 'success'], cancelled: ['Cancelled', 'danger'] }
const INDENT_COLS: Col<Indent>[] = [
  { head: 'Request no.', cell: (i) => i.number }, { head: 'Date', sort: 'date', cell: (i) => <Pair top={day(i.created_at)} note={`by ${i.created_by}`} /> }, { head: 'Material', sort: 'item', cell: (i) => <Two title={i.item.description} note={i.item.code} /> },
  { head: 'For', sort: 'project', cell: (i) => i.project?.code ?? 'General stock' }, { head: 'Asked', end: true, cell: (i) => `${n(i.quantity)} ${i.item.uom}` }, { head: 'From stock', end: true, cell: (i) => qty(i.from_stock) },
  { head: 'On order', end: true, cell: (i) => qty(i.status === 'cancelled' ? 0 : i.quantity - i.from_stock - i.to_buy) }, { head: 'To buy', end: true, cell: (i) => qty(i.to_buy, 'font-semibold text-warning') },
  { head: 'Needed by', sort: 'needed', cell: (i) => day(i.required_by) }, { head: 'Status', cell: (i) => <Badge variant={INDENT_STATE[i.status][1]}>{INDENT_STATE[i.status][0]}</Badge> }, { head: 'Remarks', off: true, cell: (i) => words(i.remarks) },
]
export function Indents({ nav }: { nav: Nav }) {
  const buyer = can(useDesk().user, 'purchase')
  return (
    <Page fill title="Requests (indents)" note="Every request for material, and whether it is covered. An indent is a request made before anything is ordered." act={buyer && <Button onClick={() => nav.go('new:indent')}><PlusIcon />Buy material</Button>}>
      <Listing<Indent> id="indents" path="indents/" cols={INDENT_COLS} find="Request, material or project" filters={['dates', 'project', { name: 'status', label: 'All', options: [['to_buy', 'To be ordered'], ['covered', 'Covered'], ['cancelled', 'Cancelled']] }]}
        open={(i) => `indent:${i.id}`} action={buyer ? (i) => i.status === 'to_buy' && <Button size="sm" variant="outline" onClick={() => nav.go(`new:order:${i.id}`)}>Order now</Button> : undefined} empty="No requests yet."
        pick={buyer ? { can: (i) => i.status === 'to_buy', label: (count) => `Order ${plural(count, 'request')}`, go: (ids) => nav.go(`new:order:${ids.join()}`) } : undefined} />
    </Page>
  )
}

const orderState = (o: Order): [string, Tone] => (o.status !== 'open' ? [o.status_name, orderTone(o)] : o.due <= 0 ? ['Fully received', 'success'] : o.expected_on < today() ? ['Late', 'danger'] : o.lines.some((l) => l.received > l.returned) ? ['Part received', 'info'] : ['To arrive', 'info'])
const oNumber: Col<Order> = { head: 'Order no.', cell: (o) => o.number }, oVendor: Col<Order> = { head: 'Vendor', sort: 'vendor', cell: (o) => <span className="block max-w-44 truncate">{o.vendor.name}</span> }
const oExpected: Col<Order> = { head: 'Expected', sort: 'expected', cell: (o) => <span className={cn(orderState(o)[0] === 'Late' && 'font-medium text-destructive')}>{day(o.expected_on)}</span> }, oState: Col<Order> = { head: 'Status', cell: (o) => <Badge variant={orderState(o)[1]}>{orderState(o)[0]}</Badge> }
const oLines: Col<Order>[] = [
  { head: 'Material', cell: (o) => <Lines count of={o.lines} show={(l) => l.item.description} /> }, { head: 'Ordered', end: true, cell: (o) => <Lines of={o.lines} show={(l) => `${n(l.quantity)} ${l.item.uom}`} /> },
  { head: 'Received', end: true, cell: (o) => <Lines of={o.lines} show={(l) => qty(l.received - l.returned)} /> }, { head: 'To come', end: true, cell: (o) => <Lines of={o.lines} show={(l) => qty(o.status === 'closed' || o.status === 'cancelled' ? 0 : l.due, 'font-semibold')} /> },
]
const ORDER_COLS: Col<Order>[] = [oNumber, { head: 'Date', sort: 'date', cell: (o) => day(o.created_at) }, oVendor, ...oLines, oExpected, oState]
const ORDER_PRICED: Col<Order>[] = [...ORDER_COLS.slice(0, -2), { head: 'Value', sort: 'value', end: true, cell: (o) => money(o.total!) }, oExpected, oState]
const oBy: Col<Order>[] = [{ head: 'Raised by', cell: (o) => o.created_by }, { head: 'Approved by', off: true, cell: (o) => o.approved_by ?? <Dash /> }, { head: 'Remarks', off: true, cell: (o) => words(o.remarks) }]
export const orderCols = (prices: boolean) => [...(prices ? ORDER_PRICED : ORDER_COLS), ...oBy]
export const sees = (user: User) => ['purchase', 'management', 'admin'].includes(user.role)
export function Orders({ nav }: { nav: Nav }) {
  const { user } = useDesk()
  return (
    <Page fill title="Purchase Orders" note="What was ordered from vendors, and how much of it has arrived." act={can(user, 'purchase') && <Button onClick={() => nav.go('new:order')}><PlusIcon />Make an order</Button>}>
      <Listing<Order> id="orders" path="orders/" cols={orderCols(sees(user))} find="Order number, vendor or material" open={(o) => `order:${o.id}`} empty="No orders yet."
        filters={['dates', ...(user.role === 'quality' ? [] : ['vendor' as const]), { name: 'status', label: 'All', options: [['awaiting', 'Awaiting approval'], ['due', 'Still to arrive'], ['late', 'Late', 'alert'], ['received', 'Fully received'], ['closed', 'Closed'], ['cancelled', 'Cancelled']] }]} />
    </Page>
  )
}

// ---------------------------------------------------------------- inward and outward

const rowTone = { ...lineTone, cancelled: 'default' } as const
const inNumber: Col<InwardRow> = { head: 'GRN no.', cell: (r) => <Pair top={r.grn.number} note={`for ${r.po.number}`} /> }, inDate: Col<InwardRow> = { head: 'Date', sort: 'date', cell: (r) => <Pair top={day(r.received_on)} note={`by ${r.entered_by}`} /> }
const inVendor: Col<InwardRow> = { head: 'Vendor', sort: 'vendor', cell: (r) => <span className="block max-w-44 truncate" title={r.vendor}>{r.vendor}</span> }, inItem: Col<InwardRow> = { head: 'Material', sort: 'item', cell: (r) => <Two title={r.item.description} note={r.item.code} /> }
const inQty: Col<InwardRow> = { head: 'Received', sort: 'quantity', end: true, cell: (r) => <b className="font-semibold">{n(r.quantity)} {r.item.uom}</b> }
const inPapers: Col<InwardRow> = { head: 'Challan and invoice', cell: (r) => <Pair top={r.challan_no || <Dash />} note={r.invoice_no ? `Invoice ${r.invoice_no}` : 'No invoice yet'} /> }
const INWARD_COLS: Col<InwardRow>[] = [
  inNumber, inDate, inVendor, inItem, inQty, { head: 'Approved', end: true, cell: (r) => qty(r.approved, 'text-success') }, { head: 'Rejected', end: true, cell: (r) => qty(r.rejected, 'text-destructive') }, { head: 'Sent back', off: true, end: true, cell: (r) => qty(r.returned) },
  { head: 'Quality', cell: (r) => <Badge variant={rowTone[r.status]}>{r.status === 'pending' ? 'Waiting' : r.status_name}</Badge> }, inPapers,
]
export function InwardList({ nav }: { nav: Nav }) {
  const { user } = useDesk()
  return (
    <Page fill title="Inward" note="Everything vendors have delivered, latest entry first. Each delivery gets a GRN, the receipt the system makes for it." act={can(user, 'store') && <Button onClick={() => nav.go('new:inward')}><PlusIcon />New inward</Button>}>
      <Listing<InwardRow> id="inward" path="inward/" cols={INWARD_COLS} find="GRN, material, vendor or invoice" open={(r) => `grn:${r.grn.id}`} empty="Nothing has come in yet."
        filters={['dates', ...(user.role === 'quality' ? [] : ['vendor' as const]), { name: 'status', label: 'All', options: [['pending', 'Waiting for check', 'alert'], ['approved', 'Approved'], ['partial', 'Partly approved'], ['rejected', 'Rejected'], ['cancelled', 'Cancelled']] }]} />
    </Page>
  )
}
/** Material comes in only against an order, so a new inward starts by picking the order. */
export const Expected = ({ nav }: { nav: Nav }) => (
  <Page fill title="Expected deliveries" note="Material that vendors still have to bring. When a delivery arrives, find its order here and press Enter inward.">
    <Listing<Order> id="expected" path="orders/?status=due&sort=expected" cols={[oNumber, oVendor, ...oLines, oExpected, oState]} find="Order number, vendor or material" filters={['vendor']} open={(o) => `order:${o.id}`} action={(o) => <Button size="sm" onClick={() => nav.go(`receive:${o.id}`)}>Enter inward</Button>}
      empty="No order is waiting for delivery. Material can come in only against an approved Purchase Order." />
  </Page>
)
export const Quality = ({ nav }: { nav: Nav }) => (
  <Page fill title="Quality check" note="Material that has arrived but cannot be used yet. Check it, then approve or reject it.">
    <Listing<InwardRow> id="quality" path="inward/?status=pending" cols={[inNumber, inDate, inVendor, inItem, inQty, inPapers]} find="GRN, material or vendor" open={(r) => `grn:${r.grn.id}`} action={(r) => <Button size="sm" onClick={() => nav.go(`grn:${r.grn.id}`)}>Check now</Button>} empty="Nothing is waiting for a check. New material appears here after its inward." />
  </Page>
)

const OUT_COLS: Col<Movement>[] = [
  { head: 'Slip no.', cell: (m) => m.reference }, { head: 'Date', sort: 'date', cell: (m) => <Pair top={day(m.at)} note={`by ${m.user}`} /> }, { head: 'Type', cell: (m) => (m.kind === 'issue' ? <Badge variant="info">Outward</Badge> : <Badge variant="success">Returned</Badge>) },
  { head: 'Material', sort: 'item', cell: (m) => <Two title={m.item.description} note={m.item.code} /> }, { head: 'Project', sort: 'project', cell: (m) => <Two className="min-w-24" title={m.project?.code} note={m.project?.name} /> },
  { head: 'Given', end: true, cell: (m) => (m.usable < 0 ? <b className="font-semibold">{n(-m.usable)} {m.item.uom}</b> : <Dash />) }, { head: 'Came back', end: true, cell: (m) => (m.usable > 0 ? <b className="font-semibold text-success">{n(m.usable)} {m.item.uom}</b> : <Dash />) },
]
const OUT_END: Col<Movement>[] = [{ head: 'Remarks', cell: (m) => (m.remarks ? <span className="block max-w-56 truncate" title={m.remarks}>{m.remarks}</span> : <Dash />) }]
export function OutwardList({ nav }: { nav: Nav }) {
  const { user } = useDesk()
  return (
    <Page fill title="Outward" note="Material given to projects, and what came back unused. Newest first." act={can(user, 'store') && <><Button variant="outline" onClick={() => nav.go('new:return')}>Return from a project</Button><Button onClick={() => nav.go('new:issue')}><PlusIcon />New outward</Button></>}>
      <Listing<Movement> id="outward" path="movements/?kind=outward" cols={[...OUT_COLS, ...(sees(user) ? [{ head: 'Value', end: true, cell: (m) => money(m.value!) } as Col<Movement>] : []), ...OUT_END]} find="Slip, material, project or remark" open={(m) => `item:${m.item.id}`} empty="Nothing has gone out yet."
        filters={['dates', 'project', { name: 'kind', label: 'All', options: [['issue', 'Given out'], ['return', 'Came back']] }]} />
    </Page>
  )
}

// ---------------------------------------------------------------- bills

const billState = (g: Grn): [string, Tone] => { const gap = g.due_on ? dayGap(today(), g.due_on) : Infinity; return g.payment_status === 'paid' ? ['Paid', 'success'] : g.payment_status === 'awaited' ? ['Invoice missing', 'info'] : gap < 0 ? [`${plural(-gap, 'day')} late`, 'danger'] : gap <= 7 ? [gap === 0 ? 'Due today' : `Due in ${plural(gap, 'day')}`, 'warning'] : ['Not due yet', 'default'] }
const BILL_COLS: Col<Grn>[] = [
  { head: 'GRN no.', cell: (g) => g.number }, { head: 'Vendor', sort: 'vendor', cell: (g) => <span className="block max-w-44 truncate">{g.vendor.name}</span> }, { head: 'Invoice no.', cell: (g) => g.invoice_no || <Dash /> }, { head: 'Invoice date', sort: 'invoice_date', cell: (g) => day(g.invoice_date) },
  { head: 'Received', sort: 'received', cell: (g) => day(g.received_on) }, { head: 'Amount', sort: 'amount', end: true, cell: (g) => money(g.invoice_amount!) }, { head: 'Paid', end: true, cell: (g) => (g.amount_paid ? money(g.amount_paid) : <Dash />) },
  { head: 'To pay', end: true, cell: (g) => <b className="font-semibold">{money(g.outstanding!)}</b> }, { head: 'Credit', cell: (g) => plural(g.credit_days!, 'day') }, { head: 'Due on', sort: 'due', cell: (g) => day(g.due_on) }, { head: 'Status', cell: (g) => <Badge variant={billState(g)[1]}>{billState(g)[0]}</Badge> },
]
export const Bills = () => (
  <Page fill title="Vendor payments" note="Payments are made outside this system. Purchase records here what Accounts has paid.">
    <Listing<Grn> id="bills" path="grns/?bills=open" cols={BILL_COLS} find="Vendor, invoice or GRN" open={(g) => `grn:${g.id}`} empty="No bill is waiting for payment."
      filters={['vendor', { name: 'bills', label: 'All unpaid', options: [['7', 'Due within 7 days'], ['15', 'Due within 15 days'], ['late', 'Overdue', 'alert'], ['awaited', 'Invoice missing'], ['paid', 'Paid']] }]}
      onData={(d) => !!d?.to_pay && <p className="text-[13px] text-muted-foreground"><b className="text-xl font-semibold tracking-tight text-foreground tabular-nums">{money(d.to_pay)}</b> to pay in this view</p>} />
  </Page>
)

// ---------------------------------------------------------------- masters

const vendorFields: FieldSpec[] = [
  { name: 'name', label: 'Vendor name' }, { name: 'contact', label: 'Contact person', optional: true }, { name: 'phone', label: 'Phone', optional: true }, { name: 'email', label: 'Email', type: 'email', optional: true }, { name: 'gstin', label: 'GSTIN', optional: true },
  { name: 'credit_days', label: 'Credit period in days', type: 'qty', hint: 'For example 30, 45 or 60. New GRNs use it. Old ones keep their terms.' }, { name: 'credit_from', label: 'Credit counts from', type: 'choice', options: [['invoice', 'Invoice date'], ['grn', 'GRN date']] }, { name: 'active', label: 'Active', type: 'check' },
]
const text = (row: object) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'boolean' ? v : String(v ?? '')])) as Values
const active = (on: boolean) => <Badge variant={on ? 'success' : 'default'}>{on ? 'Active' : 'Not active'}</Badge>
export const VendorEdit = ({ vendor: v, size }: { vendor: Vendor; size?: 'sm' }) => <FormButton label="Edit" size={size} title={v.name} fields={vendorFields} initial={text(v)} button="Save" done="Vendor saved" onSubmit={(body) => send('PATCH', `vendors/${v.id}/`, body)} />
export function Vendors() {
  const { user } = useDesk(), edit = can(user, 'purchase'), desk = useApi<Desk>('desk/')
  const cols = React.useMemo<Col<Vendor>[]>(() => { const owed = (v: Vendor) => sum((desk.data?.bills ?? []).filter((b) => b.vendor === v.name).map((b) => b.outstanding)); return [
    { head: 'Vendor', value: (v) => v.name, cell: (v) => <span className="font-medium">{v.name}</span> }, { head: 'Contact person', cell: (v) => v.contact || <Dash /> }, { head: 'Phone', cell: (v) => v.phone || <Dash /> }, { head: 'Email', cell: (v) => v.email || <Dash /> }, { head: 'GSTIN', cell: (v) => v.gstin || <Dash /> },
    { head: 'Credit', value: (v) => v.credit_days!, cell: (v) => `${plural(v.credit_days!, 'day')} from ${v.credit_from === 'grn' ? 'GRN' : 'invoice'}` }, { head: 'To pay', value: owed, end: true, cell: (v) => (owed(v) ? <b className="font-semibold">{money(owed(v))}</b> : <Dash />) }, { head: 'Status', value: (v) => String(v.active), cell: (v) => active(v.active) },
  ] }, [desk.data])
  return <Load query={useApi<Vendor[]>('vendors/')}>{(vendors) => (
    <Page fill title="Vendors" note="Click a vendor to see what was bought from them and at what rate. Credit terms set each bill's due date." act={edit && <FormButton label="New vendor" icon={<PlusIcon />} variant="primary" title="New vendor" fields={vendorFields} initial={{ credit_days: '30', active: true }} button="Create vendor" done="Vendor created" onSubmit={(v) => send('POST', 'vendors/', v)} />}>
      <Listing id="vendors" rows={vendors} cols={cols} find="Vendor, contact or GSTIN" look={(v) => `${v.name} ${v.contact} ${v.phone} ${v.email} ${v.gstin}`} empty="No vendors yet." open={(v) => `vendor:${v.id}`} action={edit ? (v) => <VendorEdit vendor={v} size="sm" /> : undefined} />
    </Page>
  )}</Load>
}

const projectFields: FieldSpec[] = [{ name: 'code', label: 'Project code' }, { name: 'name', label: 'Name' }, { name: 'active', label: 'Active', type: 'check' }]
const PROJECT_COLS: Col<Project>[] = [{ head: 'Project code', value: (p) => p.code, cell: (p) => <span className="font-medium">{p.code}</span> }, { head: 'Name', value: (p) => p.name, cell: (p) => p.name }, { head: 'Status', value: (p) => String(p.active), cell: (p) => active(p.active) }]
export function Projects() {
  const edit = can(useDesk().user, 'purchase')
  return <Load query={useApi<Project[]>('projects/')}>{(projects) => (
    <Page fill title="Projects" note="Stock is reserved for, and issued to, a project." act={edit && <FormButton label="New project" icon={<PlusIcon />} variant="primary" title="New project" fields={projectFields} initial={{ active: true }} button="Create project" done="Project created" onSubmit={(v) => send('POST', 'projects/', v)} />}>
      <Listing id="projects" rows={projects} cols={PROJECT_COLS} find="Project code or name" look={(p) => `${p.code} ${p.name}`} empty="No projects yet." action={edit ? (p) => <FormButton label="Edit" size="sm" title={p.code} fields={projectFields} initial={text(p)} button="Save" done="Project saved" onSubmit={(v) => send('PATCH', `projects/${p.id}/`, v)} /> : undefined} />
    </Page>
  )}</Load>
}

// ---------------------------------------------------------------- stock counts

const COUNT_COLS: Col<Count>[] = [
  { head: 'Count no.', cell: (c) => c.number }, { head: 'Date', sort: 'date', cell: (c) => <Pair top={day(c.created_at)} note={`by ${c.counted_by.name}`} /> }, { head: 'Material', sort: 'item', cell: (c) => <Two title={c.item.description} note={c.item.code} /> }, { head: 'System', end: true, cell: (c) => `${n(c.system)} ${c.item.uom}` }, { head: 'Counted', end: true, cell: (c) => `${n(c.counted)} ${c.item.uom}` },
  { head: 'Difference', end: true, cell: (c) => (c.difference ? <b className={cn('font-semibold', c.difference < 0 ? 'text-destructive' : 'text-success')}>{c.difference > 0 && '+'}{n(c.difference)}</b> : 'Matches') }, { head: 'Reason', cell: (c) => (c.reason ? <span className="block max-w-56 truncate" title={c.reason}>{c.reason}</span> : <Dash />) },
  { head: 'Status', cell: (c) => <Badge variant={({ pending: 'warning', authorised: 'success', refused: 'danger' } as const)[c.status]}>{c.status_name}</Badge> }, { head: 'Decided by', cell: (c) => c.decided_by ?? <Dash /> },
]
export function Counts({ nav }: { nav: Nav }) {
  const { user } = useDesk(), [busy, setBusy] = React.useState(0)
  const decide = async (c: Count, accept: boolean) => { setBusy(c.id); try { await send('POST', `counts/${c.id}/decide/`, { accept }); toast.success(accept ? 'Stock adjusted' : 'Count refused, stock unchanged') } catch (e) { toast.error((e as Error).message) } setBusy(0) }
  return (
    <Page fill title="Stock counts" note="A difference changes stock only after someone other than the counter authorises it." act={can(user, 'store') && <Button onClick={() => nav.go('new:count')}><PlusIcon />Count an item</Button>}>
      <Listing<Count> id="counts" path="counts/" cols={COUNT_COLS} find="Count, material or reason" open={(c) => `item:${c.item.id}`} empty="Nothing has been counted yet." filters={['dates', { name: 'status', label: 'All', options: [['pending', 'Waiting', 'alert'], ['authorised', 'Authorised'], ['refused', 'Refused']] }]}
        action={user.can_authorise_adjustment ? (c) => c.status === 'pending' && (c.counted_by.id !== user.id || user.role === 'admin') && <span className="inline-flex gap-2"><Button size="sm" variant="outline" disabled={busy === c.id} onClick={() => void decide(c, false)}>Refuse</Button><Button size="sm" loading={busy === c.id} onClick={() => void decide(c, true)}>Authorise</Button></span> : undefined} />
    </Page>
  )
}

// ---------------------------------------------------------------- users

const ROLES = [['purchase', 'Purchase'], ['store', 'Store'], ['quality', 'Quality'], ['management', 'Management, read-only'], ['admin', 'Super admin, can do everything']] as const
const userFields = (isNew: boolean): FieldSpec[] => [
  { name: 'first_name', label: 'First name' }, { name: 'last_name', label: 'Last name', optional: true }, { name: 'username', label: 'Username' }, { name: 'email', label: 'Email', type: 'email', optional: true, hint: 'The daily alert email goes here.' }, { name: 'role', label: 'Role', type: 'choice', options: ROLES },
  { name: 'can_approve_po', label: 'Can approve Purchase Orders', type: 'check', show: (v) => v.role === 'purchase' }, { name: 'can_authorise_adjustment', label: 'Can authorise stock adjustments', type: 'check', show: (v) => ['purchase', 'store'].includes(v.role as string) },
  { name: 'password', label: isNew ? 'Password' : 'New password', type: 'password', optional: !isNew, hint: 'At least 8 characters.' }, { name: 'is_active', label: 'Can sign in', type: 'check' },
]
// Rights that the chosen role cannot have are hidden, so they are switched off when saved.
const userBody = (v: Values) => ({ can_approve_po: false, can_authorise_adjustment: false, ...v })
const USER_COLS: Col<User>[] = [
  { head: 'Name', value: (u) => u.name, cell: (u) => <span className="flex items-center gap-2.5 font-medium"><Avatar name={u.name} size="sm" />{u.name}</span> }, { head: 'Username', value: (u) => u.username, cell: (u) => u.username }, { head: 'Role', value: (u) => u.role_name, cell: (u) => u.role_name }, { head: 'Email', cell: (u) => u.email || <Dash /> },
  { head: 'Approves orders', cell: (u) => (u.can_approve_po ? 'Yes' : <Dash />) }, { head: 'Authorises counts', cell: (u) => (u.can_authorise_adjustment ? 'Yes' : <Dash />) }, { head: 'Status', value: (u) => String(u.is_active), cell: (u) => <Badge variant={u.is_active ? 'success' : 'default'}>{u.is_active ? 'Can sign in' : 'Disabled'}</Badge> },
]
export function Users() {
  return <Load query={useApi<User[]>('accounts/users/')}>{(users) => (
    <Page fill title="Users" note="Each person has their own sign-in, so every entry shows who made it." act={<FormButton label="New user" icon={<PlusIcon />} variant="primary" title="New user" fields={userFields(true)} initial={{ is_active: true }} button="Create user" done="User created" onSubmit={(v) => send('POST', 'accounts/users/', userBody(v))} />}>
      <Listing id="users" rows={users} cols={USER_COLS} find="Name, username or role" look={(u) => `${u.name} ${u.username} ${u.role_name} ${u.email}`} empty="No users yet." action={(u) => <FormButton label="Edit" size="sm" title={u.name} fields={userFields(false)} initial={{ ...text(u), password: '' }} button="Save" done="User saved" onSubmit={(v) => send('PATCH', `accounts/users/${u.id}/`, userBody(v))} />} />
    </Page>
  )}</Load>
}

// ---------------------------------------------------------------- history

const DONE_COLS: Col<Done>[] = [{ head: 'When', cell: (d) => when(d.at) }, { head: 'Who', cell: (d) => d.user }, { head: 'What', cell: (d) => <span className="font-medium">{d.action}</span> }, { head: 'Details', cell: (d) => <span className="block max-w-2xl min-w-60 whitespace-normal">{d.detail}</span> }]
/** Who did what to one record, latest first. `about` is its address, such as order:5. */
export const HistoryPart = ({ about }: { about: string }) => <Part title="Who did what"><Listing<Done> id={`done:${about}`} path={`history/?about=${about}`} cols={DONE_COLS} empty="Nothing is recorded for this yet." /></Part>
