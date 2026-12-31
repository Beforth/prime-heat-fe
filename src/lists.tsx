import * as React from 'react'

import { may, send, useApi, type Count, type Desk, type Grn, type Indent, type Item, type Order, type Project, type User, type Vendor, type Done, type InwardRow, type Movement } from './api'
import { Badge } from './components/ui/badge'
import { Button } from './components/ui/button'
import { dayGap, plural } from './components/ui/format'
import { PlusIcon } from './components/ui/icons'
import { Kbd } from './components/ui/kbd'
import { toast } from './components/ui/toast'
import { KEYS } from './frame'
import { cn } from './lib/utils'
import { Dash, Lines, Listing, Pair, Two, type Col } from './listing'
import { BillAction, billState } from './payments'
import { FormButton, Load, Note, Page, Part, formatDay, money, n, sum, today, useDesk, useItems, when, type FieldSpec, type Nav, type Values } from './parts'
import { useUnitFields } from './units'

type Tone = 'default' | 'success' | 'warning' | 'danger' | 'info'
export const orderTone = (o: Order): Tone => (o.status === 'awaiting' ? 'warning' : o.status === 'cancelled' ? 'danger' : o.status === 'open' && o.due > 0 ? 'info' : 'success')
export const lineTone = { pending: 'warning', approved: 'success', partial: 'warning', rejected: 'danger' } as const
export const late = (day: string, today: string) => { const d = dayGap(today, day); return d < 0 ? `${plural(-d, 'day')} late` : d === 0 ? 'today' : d === 1 ? 'tomorrow' : formatDay(day) }

// ---------------------------------------------------------------- help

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

// ---------------------------------------------------------------- stock

const STOCK_VIEWS = [['low', 'At or below minimum', 'alert'], ['zero', 'Nothing in stock'], ['excess', 'Above maximum'], ['unidentified', 'Not identified']] as const
export function useItemFields(now?: Item): FieldSpec[] {
  const units = useUnitFields(now)
  return [
    { name: 'code', label: 'Item Code' }, { name: 'description', label: 'Description' }, { name: 'specification', label: 'Specification', optional: true },
    ...units,
    { name: 'min_level', label: 'Minimum level', type: 'qty', hint: 'Purchase is alerted at this level. 0 means no alert.' }, { name: 'max_level', label: 'Maximum level', type: 'qty', hint: '0 means no limit.' },
    { name: 'unidentified', label: 'Not identified yet, give it a proper code later', type: 'check' },
  ]
}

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
const VALUE_COL: Col<Item> = { head: 'Value', total: (i) => i.usable * i.average_cost!, value: (i) => i.usable * (i.average_cost ?? 0), end: true, cell: (i) => money(i.usable * i.average_cost!) }
const STATE_COL: Col<Item> = { head: 'Status', value: (i) => itemState(i)[0], cell: (i) => { const [label, tone] = itemState(i); return <Badge variant={tone}>{label}</Badge> } }
const COST_COL: Col<Item> = { head: 'Average cost', off: true, value: (i) => i.average_cost ?? 0, end: true, cell: (i) => money(i.average_cost!) }
const PRICED = [...ITEM_COLS, COST_COL, VALUE_COL, STATE_COL], UNPRICED = [...ITEM_COLS, STATE_COL]
const itemWords = (i: Item) => `${i.code} ${i.description} ${i.specification}`
const itemKeep = (i: Item, f: Record<string, string>) => (f.view === 'low' ? low(i) : f.view === 'excess' ? excess(i) : f.view === 'unidentified' ? i.unidentified : f.view === 'zero' ? i.usable === 0 : true)
export function Items() {
  const { user } = useDesk()
  return <Load query={useItems()}>{(items) => (
    <Page fill title="Stock" note="Free means anyone can use it. Reserved means it is kept for a project." act={may(user, 'edit_items') && <NewItem />}>
      <Listing id="items" rows={items} cols={items.some((i) => i.average_cost != null) ? PRICED : UNPRICED} find="Item Code or material" look={itemWords} keep={itemKeep} filters={[{ name: 'view', label: 'All', options: STOCK_VIEWS }]} open={(i) => `item:${i.id}`} empty="No items yet. The administrator adds them." />
    </Page>
  )}</Load>
}
export const itemBody = (v: Values) => ({ ...v, min_level: v.min_level || 0, max_level: v.max_level || 0 })
function NewItem() {
  const { finish } = useDesk(), itemFields = useItemFields(), [similar, setSimilar] = React.useState<{ text: string; list: Item[] }>()
  return <FormButton label="New item" icon={<PlusIcon />} variant="primary" title="New Item Code" initial={{ min_level: '0', max_level: '0' }} button="Create item"
    fields={itemFields}
    aside={(v) => similar?.text === v.description && <Note><p className="font-medium">Similar items already exist:</p><ul className="mt-1">{similar.list.map((i) => <li key={i.id}>{i.code}, {i.description}</li>)}</ul><p className="mt-1">Press Create item again only if this is a different material.</p></Note>}
    onSubmit={async (v) => {
      const reply = await send<Item & { similar?: Item[] }>('POST', 'items/', { ...itemBody(v), confirm_similar: similar?.text === v.description })
      if (reply.similar) { setSimilar({ text: v.description as string, list: reply.similar }); throw new Error('Check the similar items first.') }
      toast.success(`${reply.code} created`); finish(`item:${reply.id}`)
    }} />
}

// ---------------------------------------------------------------- purchase

const INDENT_STATE: Record<Indent['status'], [string, Tone]> = { to_buy: ['To be ordered', 'warning'], covered: ['Covered', 'success'], cancelled: ['Cancelled', 'danger'] }
const INDENT_COLS: Col<Indent>[] = [
  { head: 'Request no.', cell: (i) => i.number }, { head: 'Date', sort: 'date', cell: (i) => <Pair top={day(i.created_at)} note={`by ${i.created_by}`} /> }, { head: 'Material', sort: 'item', cell: (i) => <Two title={i.item.description} note={i.item.code} /> },
  { head: 'For', sort: 'project', cell: (i) => i.project?.code ?? 'General stock' }, { head: 'Asked', end: true, cell: (i) => `${n(i.quantity)} ${i.item.uom}` }, { head: 'From stock', end: true, cell: (i) => qty(i.from_stock) },
  { head: 'On order', end: true, cell: (i) => qty(i.status === 'cancelled' ? 0 : i.quantity - i.from_stock - i.to_buy - i.waived) }, { head: 'To buy', end: true, cell: (i) => (i.item.buy_uom && i.to_buy ? <Pair end top={qty(i.to_buy, 'font-semibold text-warning')} note={`${n(i.to_order)} ${i.item.buy_uom}`} /> : qty(i.to_buy, 'font-semibold text-warning')) },
  { head: 'Needed by', sort: 'needed', cell: (i) => day(i.required_by) }, { head: 'Status', cell: (i) => <Badge variant={INDENT_STATE[i.status][1]}>{INDENT_STATE[i.status][0]}</Badge> }, { head: 'Remarks', off: true, cell: (i) => words(i.remarks) },
]
export function Indents({ nav }: { nav: Nav }) {
  const { user } = useDesk(), asks = may(user, 'make_requests'), buyer = may(user, 'make_orders')
  return (
    <Page fill title="Requests (indents)" note="Every request for material, and whether it is covered. An indent is a request made before anything is ordered." act={asks && <Button onClick={() => nav.go('new:indent')}><PlusIcon />Buy material</Button>}>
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
  { head: 'Material', cell: (o) => <Lines count of={o.lines} show={(l) => l.item.description} /> }, { head: 'Ordered', end: true, cell: (o) => <Lines of={o.lines} show={(l) => `${n(l.buy_quantity)} ${l.buy_uom}`} /> },
  { head: 'Received', end: true, cell: (o) => <Lines of={o.lines} show={(l) => qty(l.buy_received)} /> }, { head: 'To come', end: true, cell: (o) => <Lines of={o.lines} show={(l) => qty(o.status === 'closed' || o.status === 'cancelled' ? 0 : l.due > 0 ? l.buy_due : 0, 'font-semibold')} /> },
]
const ORDER_COLS: Col<Order>[] = [oNumber, { head: 'Date', sort: 'date', cell: (o) => day(o.created_at) }, oVendor, ...oLines, oExpected, oState]
const ORDER_PRICED: Col<Order>[] = [...ORDER_COLS.slice(0, -2), { head: 'Value', total: (o) => (o.status === 'cancelled' ? 0 : o.total!), sort: 'value', end: true, cell: (o) => money(o.total!) }, oExpected, oState]
const oBy: Col<Order>[] = [{ head: 'Raised by', cell: (o) => o.created_by }, { head: 'Approved by', off: true, cell: (o) => o.approved_by ?? <Dash /> }, { head: 'Remarks', off: true, cell: (o) => words(o.remarks) }]
export const orderCols = (prices: boolean) => [...(prices ? ORDER_PRICED : ORDER_COLS), ...oBy]
export const sees = (user: User) => may(user, 'view_prices')
export function Orders({ nav }: { nav: Nav }) {
  const { user } = useDesk()
  return (
    <Page fill title="Purchase Orders" note="What was ordered from vendors, and how much of it has arrived." act={may(user, 'make_orders') && <Button onClick={() => nav.go('new:order')}><PlusIcon />Make an order</Button>}>
      <Listing<Order> id="orders" path="orders/" cols={orderCols(sees(user))} find="Order number, vendor or material" open={(o) => `order:${o.id}`} empty="No orders yet."
        filters={['dates', 'vendor', { name: 'status', label: 'All', options: [['awaiting', 'Awaiting approval'], ['due', 'Still to arrive'], ['late', 'Late', 'alert'], ['received', 'Fully received'], ['closed', 'Closed'], ['cancelled', 'Cancelled']] }]} />
    </Page>
  )
}

// ---------------------------------------------------------------- inward and outward

const rowTone = { ...lineTone, cancelled: 'default' } as const
const inNumber: Col<InwardRow> = { head: 'GRN no.', cell: (r) => <Pair top={r.grn.number} note={`for ${r.po.number}`} /> }, inDate: Col<InwardRow> = { head: 'Date', sort: 'date', cell: (r) => <Pair top={day(r.received_on)} note={`by ${r.entered_by}`} /> }
const inVendor: Col<InwardRow> = { head: 'Vendor', sort: 'vendor', cell: (r) => <span className="block max-w-44 truncate" title={r.vendor}>{r.vendor}</span> }, inItem: Col<InwardRow> = { head: 'Material', sort: 'item', cell: (r) => <Two title={r.item.description} note={r.item.code} /> }
const inQty: Col<InwardRow> = { head: 'Received', sort: 'quantity', end: true, cell: (r) => <Pair end top={<b className="font-semibold">{n(r.quantity)} {r.item.uom}</b>} note={r.buy_uom !== r.item.uom && `${n(r.buy_quantity)} ${r.buy_uom}`} /> }
const inPapers: Col<InwardRow> = { head: 'Challan and invoice', cell: (r) => <Pair top={r.challan_no || <Dash />} note={r.invoice_no ? `Invoice ${r.invoice_no}` : 'No invoice yet'} /> }
const INWARD_COLS: Col<InwardRow>[] = [
  inNumber, inDate, inVendor, inItem, inQty, { head: 'Approved', end: true, cell: (r) => qty(r.approved, 'text-success') }, { head: 'Rejected', end: true, cell: (r) => qty(r.rejected, 'text-destructive') }, { head: 'Sent back', off: true, end: true, cell: (r) => qty(r.returned) },
  { head: 'Quality', cell: (r) => <Badge variant={rowTone[r.status]}>{r.status === 'pending' ? 'Waiting' : r.status_name}</Badge> }, inPapers,
]
export function InwardList({ nav }: { nav: Nav }) {
  const { user } = useDesk()
  return (
    <Page fill title="Inward" note="Everything vendors have delivered, latest entry first. Each delivery gets a GRN, the receipt the system makes for it." act={may(user, 'make_inward') && <Button onClick={() => nav.go('new:inward')}><PlusIcon />New inward</Button>}>
      <Listing<InwardRow> id="inward" path="inward/" cols={INWARD_COLS} find="GRN, material, vendor or invoice" open={(r) => `grn:${r.grn.id}`} empty="Nothing has come in yet."
        filters={['dates', 'vendor', { name: 'status', label: 'All', options: [['pending', 'Waiting for check', 'alert'], ['approved', 'Approved'], ['partial', 'Partly approved'], ['rejected', 'Rejected'], ['cancelled', 'Cancelled']] }]} />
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
    <Page fill title="Outward" note="Material given to projects, and what came back unused. Newest first." act={may(user, 'make_outward') && <><Button variant="outline" onClick={() => nav.go('new:return')}>Return from a project</Button><Button onClick={() => nav.go('new:issue')}><PlusIcon />New outward</Button></>}>
      <Listing<Movement> id="outward" path="movements/?kind=outward" cols={[...OUT_COLS, ...(sees(user) ? [{ head: 'Value', end: true, cell: (m) => money(m.value!) } as Col<Movement>] : []), ...OUT_END]} find="Slip, material, project or remark" open={(m) => `item:${m.item.id}`} action={(m) => <Button size="sm" variant="ghost" title={`Print ${m.reference}`} onClick={() => nav.go(`paper:slip:${m.id}`)}>Print slip</Button>} empty="Nothing has gone out yet."
        filters={['dates', 'project', { name: 'kind', label: 'All', options: [['issue', 'Given out'], ['return', 'Came back']] }]} />
    </Page>
  )
}

// ---------------------------------------------------------------- bills

const BILL_COLS: Col<Grn>[] = [
  { head: 'GRN no.', cell: (g) => g.number }, { head: 'Vendor', sort: 'vendor', cell: (g) => <span className="block max-w-44 truncate">{g.vendor.name}</span> }, { head: 'Invoice no.', cell: (g) => g.invoice_no || <Dash /> }, { head: 'Invoice date', sort: 'invoice_date', cell: (g) => day(g.invoice_date) },
  { head: 'Received', sort: 'received', cell: (g) => day(g.received_on) }, { head: 'Amount', total: (g) => g.invoice_amount!, sort: 'amount', end: true, cell: (g) => (g.invoice_no ? money(g.invoice_amount!) : <Dash />) }, { head: 'Paid', total: (g) => g.amount_paid!, end: true, cell: (g) => (g.amount_paid ? money(g.amount_paid) : <Dash />) },
  { head: 'To pay', total: (g) => g.outstanding!, end: true, cell: (g) => (g.invoice_no ? <b className="font-semibold">{money(g.outstanding!)}</b> : <Dash />) }, { head: 'Credit', cell: (g) => plural(g.credit_days!, 'day') }, { head: 'Due on', sort: 'due', cell: (g) => day(g.due_on) }, { head: 'Status', cell: (g) => <Badge variant={billState(g)[1]}>{billState(g)[0]}</Badge> },
]
export const Bills = () => { const { user } = useDesk(); return (
  <Page fill title="Vendor payments" note="Add each invoice when it comes, then record what Accounts has paid. No money is sent from here.">
    <Listing<Grn> id="bills" path="grns/?bills=open" cols={BILL_COLS} find="Vendor, invoice or GRN" open={(g) => `grn:${g.id}`} action={may(user, 'record_payments') ? (g) => <BillAction grn={g} /> : undefined} empty="No bill is waiting for payment."
      filters={['vendor', { name: 'bills', label: 'All unpaid', options: [['7', 'Due within 7 days'], ['15', 'Due within 15 days'], ['late', 'Overdue', 'alert'], ['awaited', 'Invoice missing'], ['paid', 'Paid']] }]}
      onData={(d) => !!d?.to_pay && <p className="text-[13px] text-muted-foreground"><b className="text-xl font-semibold tracking-tight text-foreground tabular-nums">{money(d.to_pay)}</b> to pay in this view</p>} />
  </Page>
) }

// ---------------------------------------------------------------- masters

const vendorFields: FieldSpec[] = [
  { name: 'name', label: 'Vendor name' }, { name: 'contact', label: 'Contact person', optional: true }, { name: 'phone', label: 'Phone', optional: true }, { name: 'email', label: 'Email', type: 'email', optional: true }, { name: 'gstin', label: 'GSTIN', optional: true },
  { name: 'credit_days', label: 'Credit period in days', type: 'qty', hint: 'For example 30, 45 or 60. New GRNs use it. Old ones keep their terms.' }, { name: 'credit_from', label: 'Credit counts from', type: 'choice', options: [['invoice', 'Invoice date'], ['grn', 'GRN date']] }, { name: 'active', label: 'Active', type: 'check' },
]
const text = (row: object) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'boolean' ? v : String(v ?? '')])) as Values
const active = (on: boolean) => <Badge variant={on ? 'success' : 'default'}>{on ? 'Active' : 'Not active'}</Badge>
export const VendorEdit = ({ vendor: v, size }: { vendor: Vendor; size?: 'sm' }) => <FormButton label="Edit" size={size} title={v.name} fields={vendorFields} initial={text(v)} button="Save" done="Vendor saved" onSubmit={(body) => send('PATCH', `vendors/${v.id}/`, body)} />
export function Vendors() {
  const { user } = useDesk(), edit = may(user, 'edit_vendors'), desk = useApi<Desk>('desk/')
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
  const edit = may(useDesk().user, 'edit_projects')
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
    <Page fill title="Stock counts" note="A difference changes stock only after someone other than the counter authorises it." act={may(user, 'make_counts') && <Button onClick={() => nav.go('new:count')}><PlusIcon />Count an item</Button>}>
      <Listing<Count> id="counts" path="counts/" cols={COUNT_COLS} find="Count, material or reason" open={(c) => `item:${c.item.id}`} empty="Nothing has been counted yet." filters={['dates', { name: 'status', label: 'All', options: [['pending', 'Waiting', 'alert'], ['authorised', 'Authorised'], ['refused', 'Refused']] }]}
        action={may(user, 'approve_counts') ? (c) => c.status === 'pending' && (c.counted_by.id !== user.id || user.is_admin) && <span className="inline-flex gap-2"><Button size="sm" variant="outline" disabled={busy === c.id} onClick={() => void decide(c, false)}>Refuse</Button><Button size="sm" loading={busy === c.id} onClick={() => void decide(c, true)}>Authorise</Button></span> : undefined} />
    </Page>
  )
}

// ---------------------------------------------------------------- history

const DONE_COLS: Col<Done>[] = [{ head: 'When', cell: (d) => when(d.at) }, { head: 'Who', cell: (d) => d.user }, { head: 'What', cell: (d) => <span className="font-medium">{d.action}</span> }, { head: 'Details', cell: (d) => <span className="block max-w-2xl min-w-60 whitespace-normal">{d.detail}</span> }]
/** Who did what to one record, latest first. `about` is its address, such as order:5. */
export const HistoryPart = ({ about }: { about: string }) => <Part title="Who did what"><Listing<Done> id={`done:${about}`} path={`history/?about=${about}`} cols={DONE_COLS} empty="Nothing is recorded for this yet." /></Part>
