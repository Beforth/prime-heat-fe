import { keepPreviousData, useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { call, may, send, useApi, type Desk, type Grn, type Indent, type Item, type ItemDetail, type ItemRate, type ItemRef, type Order, type OrderDetail, type OrderLine, type Plan, type Count } from './api'
import { Button } from './components/ui/button'
import { plural } from './components/ui/format'
import { XIcon } from './components/ui/icons'
import { Input, Textarea } from './components/ui/input'
import { Field } from './components/ui/label'
import { TableRow } from './components/ui/table'
import { toast } from './components/ui/toast'
import { Dash, EntryCell, EntryItem, EntryNumber, EntryTable, Pair } from './listing'
import { NumberInput } from './number-input'
import { Form, ItemPicker, Load, None, Note, Page, Part, ProjectPicker, PageBar, Columns, SmartForm, StockBar, Tick, VendorPicker, formatDay, link, money, n, sum, toField, today, useDesk, useItems, useSave, type Nav, type Values } from './parts'
import { cn } from './lib/utils'
import { Change, RateHint, rate } from './rates'
import { alsoUsed, buyUnit, conversion, toUse, usePlaces } from './units'

/** The check that stops repeat purchases. Nothing can be saved before the stock position is on screen. */
export function NewIndent({ item: first = '' }: { item?: string }) {
  const { finish } = useDesk(), items = useItems().data ?? [], places = usePlaces()
  const [item, setItem] = React.useState(first), [project, setProject] = React.useState(''), [quantity, setQuantity] = React.useState(''), [by, setBy] = React.useState(''), [remarks, setRemarks] = React.useState('')
  const [anyway, setAnyway] = React.useState(false), [why, setWhy] = React.useState('')
  const ask = React.useDeferredValue(JSON.stringify({ item, project: project === 'general' ? null : project, quantity })), filled = !!item && !!project && Number(quantity) > 0
  // The deferred question can lag behind the fields, so it must be complete as well.
  const asked = JSON.parse(ask) as { item: string; quantity: string }, ready = filled && !!asked.item && Number(asked.quantity) > 0
  const check = useQuery({ queryKey: ['indents/check/', ask], queryFn: () => call<Plan>('POST', 'indents/check/', asked), enabled: ready, placeholderData: keepPreviousData })
  const plan = ready ? check.data : undefined, picked = items.find((i) => String(i.id) === item), u = picked?.uom ?? '', general = project === 'general', needsWhy = !!plan?.warn && (general || anyway)
  const buy = plan ? (anyway && !general ? Number(quantity) : plan.to_buy) : 0, stale = check.isPlaceholderData || check.isFetching || asked.quantity !== quantity
  const it = useSave({ item, project, quantity, by, remarks, anyway, why }, {
    ...(!item && { item: 'Pick an item.' }), ...(!project && { project: 'Pick a project, or General stock.' }), ...(!(Number(quantity) > 0) && { quantity: 'Enter how much you need.' }), ...(needsWhy && !why.trim() && { override_reason: 'Write why more is needed.' }) })
  const submit = async () => {
    if (!plan || stale) throw new Error(check.error?.message ?? 'The stock is still being checked. Try again in a moment.')
    const made = await send<Indent>('POST', 'indents/', { item, project: general ? null : project, quantity, required_by: by || null, remarks, override_reason: needsWhy ? why : '', expected_to_buy: buy })
    toast.success(`${made.number} raised`, made.to_buy ? `${n(made.to_buy)} ${u} to buy` : 'Nothing to buy'); finish(`indent:${made.id}`)
  }
  return (
    <Page title="Buy material" note="Fill in what you need. The system checks your stock first, so you only buy what is missing. This request is called an indent.">
      <Form of={it} start onSave={submit} className="grid gap-4"><Columns side={<StockSide item={picked} />}>
        <Part title="What you need"><div className="grid items-start gap-4 @lg/page:grid-cols-2">
          <Field label="Item" error={it.bad.item} className="@lg/page:col-span-2"><ItemPicker value={item} onChange={setItem} /></Field>
          <Field label="For" error={it.bad.project}><ProjectPicker general value={project} onChange={setProject} /></Field>
          <Field label={`Quantity${u && `, ${u}`}`} error={it.bad.quantity}><NumberInput places={places(u)} value={quantity} onValue={setQuantity} /></Field>
          <Field label="Required by (optional)" error={it.bad.required_by}><Input type="date" value={by} onChange={(e) => setBy(e.target.value)} /></Field>
          <Field label="Remarks (optional)"><Input value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field>
        </div></Part>
        <Part title="What will happen">{check.isError && ready ? <Note tone="danger">{check.error.message}</Note> : !plan ? <p className="text-[13px] text-muted-foreground">{filled ? 'Checking the stock' : 'Fill in the item, who it is for and the quantity. Then you see here how much stock covers and how much has to be bought.'}</p> : <div aria-live="polite" className="grid gap-4">
          {plan.warn && <Note><p className="font-semibold">This material is already here or on order</p><p className="mt-0.5">{n(plan.available)} {u} is free in stock{plan.on_order > 0 && <>, and {n(plan.on_order)} {u} is coming on {plan.orders.map((o) => o.number).join(', ')}</>}.</p></Note>}
          {!general && !anyway && <Split plan={plan} u={u} total={Number(quantity)} />}
          {plan.warn && !general && <Tick checked={anyway} onChange={setAnyway}>Buy the full {n(Number(quantity))} {u} anyway</Tick>}
          {needsWhy && <Field label="Why buy more?" error={it.bad.override_reason} hint="Management sees this in the warnings report."><Textarea rows={2} value={why} onChange={(e) => setWhy(e.target.value)} /></Field>}</div>}</Part>
        </Columns>
        <PageBar of={it} sum={plan && <span><b className="font-semibold">{n(buy)} {u}</b> to buy{picked?.buy_uom && buy === plan.to_buy && buy > 0 && `, ${n(plan.to_order)} ${picked.buy_uom}`}{!general && !anyway && plan.from_stock > 0 && `, ${n(plan.from_stock)} ${u} from stock`}</span>}>{!plan ? 'Save request' : buy ? `Save, ${n(buy)} ${u} to buy` : 'Save, nothing to buy'}</PageBar></Form>
    </Page>
  )
}
/** What is known about the picked item, beside the form that asks for it. */
function StockSide({ item: i }: { item?: Item }) {
  const { user } = useDesk()
  return <Part title={i ? 'This item now' : 'Stock'}>{!i ? <p className="text-[13px] text-muted-foreground">Pick an item to see what is in stock, reserved and on order.</p> : <>
    <p className="text-sm font-medium">{i.description}</p><p className="text-xs text-muted-foreground">{i.code}{i.specification && `, ${i.specification}`}</p>
    <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">{n(i.available)}<span className="ms-1.5 text-sm font-normal text-muted-foreground">{i.uom} free</span></p>
    <dl className="mt-3 grid gap-1.5 border-t pt-3 text-[13px]">{([['In stock', i.usable], ['Reserved for projects', i.reserved], ['On order', i.on_order], ['Waiting for quality', i.pending], ['Minimum', i.min_level]] as const).map(([label, value]) => <div key={label} className="flex justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd className="font-medium tabular-nums">{value ? `${n(value)} ${i.uom}` : <Dash />}</dd></div>)}{i.buy_uom && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Bought in {i.buy_uom}</dt><dd className="font-medium">{conversion(i)}</dd></div>}</dl>
    {may(user, 'view_prices') && <div className="mt-3 border-t pt-3 empty:hidden"><RateHint item={i.id} /></div>}</>}</Part>
}
function Split({ plan, u, total }: { plan: Plan; u: string; total: number }) {
  const parts = [['Reserve from stock', plan.from_stock, 'bg-primary'], ['Already on order', plan.from_order, 'bg-primary/35'], ['Buy', plan.to_buy, 'bg-warning']] as const
  return <div><div aria-hidden className="flex h-12 gap-0.5 overflow-hidden rounded-lg bg-foreground/6">{parts.map(([label, value, tone]) => value > 0 && <span key={label} className={cn('transition-[width] duration-(--dur-medium)', tone)} style={{ width: `${(value / total) * 100}%` }} />)}</div><dl className="mt-3 grid grid-cols-3 gap-3">{parts.map(([label, value, tone]) => <div key={label}><dt className="flex items-center gap-2 text-xs text-muted-foreground"><span aria-hidden className={cn('size-2.5 shrink-0 rounded-sm', tone)} />{label}</dt><dd className="mt-0.5 text-xl font-semibold tabular-nums">{n(value)} {u}</dd></div>)}</dl></div>
}

export const NewOrder = ({ pick, nav }: { pick?: string; nav: Nav }) => <Load query={useApi<Desk>('desk/')}>{(desk) => <OrderForm open={desk.to_buy!} pick={pick} nav={nav} />}</Load>
function OrderForm({ open, pick, nav }: { open: Indent[]; pick?: string; nav: Nav }) {
  const { finish } = useDesk(), places = usePlaces(), fresh = (i: Indent) => ({ quantity: String(i.to_order), rate: '', excess_reason: '' })
  const [vendor, setVendor] = React.useState(''), [by, setBy] = React.useState(''), [remarks, setRemarks] = React.useState('')
  // Until someone edits the list, it holds the requests they came from.
  type Rows = Record<number, ReturnType<typeof fresh>>
  const [edited, setEdited] = React.useState<Rows>(), rows: Rows = edited ?? Object.fromEntries(open.filter((i) => pick?.split(',').includes(String(i.id))).map((i) => [i.id, fresh(i)])), rates = useApi<ItemRate[]>('rates/').data
  const chosen = open.filter((i) => rows[i.id]), total = sum(chosen.map((i) => Number(rows[i.id]!.quantity) * Number(rows[i.id]!.rate)))
  // Typing in a row picks it.
  const set = (i: Indent, part: Partial<Rows[number]>) => setEdited({ ...rows, [i.id]: { ...(rows[i.id] ?? fresh(i)), ...part } })
  const tick = (list: Indent[], on: boolean) => setEdited(on ? { ...Object.fromEntries(list.map((i) => [i.id, fresh(i)])), ...rows } : Object.fromEntries(Object.entries(rows).filter(([id]) => !list.some((i) => String(i.id) === id))))
  const it = useSave({ vendor, by, remarks, edited }, {
    ...(!vendor && { vendor: 'Pick a vendor.' }), ...(!by && { expected_on: 'Pick the date the vendor promised.' }), ...(!chosen.length && { lines: 'Enter the rate of what you want to order.' }),
    ...Object.fromEntries(chosen.flatMap((i) => { const r = rows[i.id]!; return [...(Number(r.quantity) > 0 ? [] : [[`quantity${i.id}`, 'Enter a quantity.']]), ...(Number(r.rate) > 0 ? [] : [[`rate${i.id}`, 'Enter the rate.']]), ...(Number(r.quantity) > i.to_order && !r.excess_reason.trim() ? [[`why${i.id}`, 'Write why more is needed.']] : [])] })) })
  const submit = async () => {
    const made = await send<Order>('POST', 'orders/', { vendor, expected_on: by, remarks, lines: chosen.map((i) => ({ indent: i.id, ...rows[i.id]! })) })
    toast.success(`${made.number} raised`, made.status === 'awaiting' ? 'It is above the limit and waits for approval.' : undefined); finish(`order:${made.id}`)
  }
  return (
    <Page title="Make an order" note="Pick the vendor, then type the rate of each material you want to order. Only material that stock does not cover is listed here.">
      {open.length === 0 ? <None>Nothing is waiting to be ordered. Start with <button type="button" className={link} onClick={() => nav.go('new:indent')}>Buy material</button>.</None> : <Form of={it} start onSave={submit} className="grid gap-4">
        <Part title="Order"><div className="grid items-start gap-4 @lg/page:grid-cols-2 @4xl/page:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,2fr)]"><Field label="Vendor" error={it.bad.vendor}><VendorPicker value={vendor} onChange={setVendor} /></Field><Field label="Expected delivery" error={it.bad.expected_on}><Input type="date" min={today()} value={by} onChange={(e) => setBy(e.target.value)} /></Field><Field label="Remarks (optional)" className="@lg/page:col-span-2 @4xl/page:col-span-1"><Input value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field></div></Part>
        <Part title="What to order" more={`${chosen.length} of ${open.length} picked`}><EntryTable heads={[{ label: <input type="checkbox" data-skip aria-label="Pick everything" checked={chosen.length === open.length} onChange={(e) => tick(open, e.target.checked)} className="block size-4 accent-(--primary)" /> }, { label: 'Material' }, { label: 'For', wide: true }, { label: 'Needed by', wide: true }, { label: 'To buy', end: true, wide: true }, { label: 'Last rate', end: true, wide: true }, { label: 'Quantity', end: true }, { label: 'Rate, ₹', end: true }, { label: 'Amount', end: true, wide: true }]}>
          {open.map((i) => { const r = rows[i.id], u = buyUnit(i.item), past = rates?.find((x) => x.id === i.item.id), own = past?.vendors.find((v) => String(v.id) === vendor), last = own?.last ?? past?.last?.rate, best = past?.vendors[0], gap = last && Number(r?.rate) ? Math.round(((Number(r!.rate) - last) / last) * 1000) / 10 : null; return <React.Fragment key={i.id}>
            <TableRow className={cn('hover:bg-transparent', r && 'bg-accent/50 hover:bg-accent/50')}>
              <EntryCell><input type="checkbox" data-skip aria-label={`Order ${i.item.description} for ${i.number}`} checked={!!r} onChange={(e) => tick([i], e.target.checked)} className="block size-4 accent-(--primary)" /></EntryCell>
              <EntryCell><EntryItem title={i.item.description} note={`${i.item.code}, ${i.number}`} small={`${n(i.to_order)} ${u} to buy`} /></EntryCell>
              <EntryCell wide>{i.project?.code ?? 'General stock'}</EntryCell><EntryCell wide>{i.required_by ? formatDay(i.required_by) : <Dash />}</EntryCell><EntryCell wide end><Pair end top={`${n(i.to_order)} ${u}`} note={i.item.buy_uom && `${n(i.to_buy)} ${i.item.uom}`} /></EntryCell>
              <EntryCell wide end>{last == null ? <Dash /> : <Pair end top={<span className="inline-flex items-center gap-2">{gap != null && Math.abs(gap) >= 0.5 && <Change of={gap} />}{rate(last)}</span>} note={best && best.last < last ? `${rate(best.last)} at ${best.name}` : own ? 'From this vendor' : past!.last!.vendor.name} />}</EntryCell>
              <EntryCell end><EntryNumber label={`Quantity of ${i.item.description}`} unit={u} className="w-16 px-2 @2xl/page:w-24" places={places(u)} note={i.item.buy_uom && `= ${n(toUse(Number(r ? r.quantity : i.to_order), i.item, places(i.item.uom)))} ${i.item.uom}`} value={r ? r.quantity : String(i.to_order)} error={it.bad[`quantity${i.id}`]} onValue={(quantity) => set(i, { quantity })} /></EntryCell>
              <EntryCell end><EntryNumber label={`Rate of ${i.item.description}`} className="w-20 px-1.5 @2xl/page:w-30 @2xl/page:px-2" note={i.item.buy_uom && `per ${u}`} places={2} value={r?.rate ?? ''} error={it.bad[`rate${i.id}`]} onValue={(rate) => set(i, { rate })} /></EntryCell>
              <EntryCell wide end className="font-semibold">{r && Number(r.rate) > 0 ? money(Number(r.quantity) * Number(r.rate)) : <Dash />}</EntryCell>
            </TableRow>
            {r && Number(r.quantity) > i.to_order && <TableRow className="bg-accent/50 hover:bg-accent/50"><EntryCell colSpan={9}><Field label={`Why ${n(Number(r.quantity) - i.to_order)} ${u} more than needed?`} error={it.bad[`why${i.id}`]} className="ms-auto max-w-xl"><Input value={r.excess_reason} onChange={(e) => set(i, { excess_reason: e.target.value })} /></Field></EntryCell></TableRow>}
          </React.Fragment> })}
          <TableRow className="hover:bg-transparent"><EntryCell colSpan={9}><span className="flex justify-between gap-3 text-sm font-semibold"><span className="text-destructive">{it.bad.lines ?? <span className="text-foreground">Total</span>}</span><span className="tabular-nums">{money(total)}</span></span></EntryCell></TableRow>
        </EntryTable></Part>
        <PageBar of={it} sum={chosen.length > 0 && <span>{plural(chosen.length, 'material')}, <b className="font-semibold tabular-nums">{money(total)}</b></span>}>Save order</PageBar></Form>}
    </Page>
  )
}

export const Receive = ({ id }: { id: number }) => <Load query={useApi<OrderDetail>(`orders/${id}/`)}>{(o) => <ReceiveForm o={o} />}</Load>
function ReceiveForm({ o }: { o: OrderDetail }) {
  const { finish } = useDesk(), places = usePlaces(), [real, setReal] = React.useState<Record<number, string>>({}), due = o.lines.filter((l) => l.due > 0), two = due.some((l) => l.buy_uom !== l.item.uom), some = (l: { id: number }) => Number(got[l.id]) > 0
  const [got, setGot] = React.useState<Record<number, string>>({}), [f, setF] = React.useState({ received_on: today(), challan_no: '', challan_date: '', invoice_no: '', invoice_date: '', invoice_amount: '' })
  /** What arrived in the unit it is used in, by the conversion of the order. */
  const usual = (l: OrderLine) => (!Number(got[l.id]) ? 0 : Number(got[l.id]) === l.buy_due ? l.due : toUse(Number(got[l.id]), l, places(l.item.uom)))
  const it = useSave({ got, real, f }, {
    ...(!due.some(some) && { lines: 'Enter how much arrived of at least one material.' }), ...Object.fromEntries(due.filter((l) => Number(got[l.id]) > l.buy_due).map((l) => [`got${l.id}`, `Only ${n(l.buy_due)} ${l.buy_uom} is still due.`])), ...Object.fromEntries(due.filter((l) => some(l) && real[l.id] != null && !(Number(real[l.id]) > 0)).map((l) => [`real${l.id}`, `Enter how many ${l.item.uom}.`])),
    ...(!f.received_on && { received_on: 'Pick the date it arrived.' }), ...(!f.challan_no.trim() && !f.invoice_no.trim() && { challan_no: 'Enter the challan number or the invoice number.' }),
    ...(f.invoice_no.trim() && !f.invoice_date && { invoice_date: 'Enter the date on the invoice.' }), ...(f.invoice_no.trim() && !Number(f.invoice_amount) && { invoice_amount: 'Enter the amount on the invoice.' }) })
  const input = (name: keyof typeof f, label: string, type = 'text') => <Field label={label} error={it.bad[name]}><Input type={type} max={name === 'received_on' ? today() : undefined} value={f[name]} onChange={(e) => setF({ ...f, [name]: e.target.value })} /></Field>
  const submit = async () => {
    const made = await send<Grn>('POST', 'grns/', { po: o.id, ...f, challan_date: f.challan_date || null, invoice_date: f.invoice_date || null, invoice_amount: f.invoice_amount || 0, lines: due.filter(some).map((l) => ({ po_line: l.id, quantity: got[l.id], ...(l.buy_uom !== l.item.uom && real[l.id] != null && { measured: real[l.id] }) })) })
    toast.success(`Inward saved as ${made.number}`); finish(`grn:${made.id}`)
  }
  return (
    <Page title={`Inward from ${o.vendor.name}`} note={`Enter what really arrived for ${o.number}. Saving makes the GRN, the receipt for this delivery.`}>
      {due.length === 0 ? <None>Everything on this order has been received.</None> : <Form of={it} start onSave={submit} className="grid gap-4">
        <Part title="What arrived" more={<Button type="button" variant="outline" size="xs" onClick={() => { setGot(Object.fromEntries(due.map((l) => [l.id, String(l.buy_due)]))); setReal({}) }}>Everything arrived</Button>}><EntryTable heads={[{ label: 'Material' }, { label: 'Ordered', end: true, wide: true }, { label: 'Received before', end: true, wide: true }, { label: 'Still due', end: true }, { label: 'Arrived now', end: true }, ...(two ? [{ label: 'Measured', end: true }] : [])]}>
          {due.map((l, k) => <TableRow key={l.id} className="hover:bg-transparent"><EntryCell><EntryItem title={l.item.description} note={l.item.code} /></EntryCell><EntryCell wide end><Pair end top={`${n(l.buy_quantity)} ${l.buy_uom}`} note={alsoUsed(l, l.planned)} /></EntryCell><EntryCell wide end>{l.buy_received ? n(l.buy_received) : <Dash />}</EntryCell><EntryCell end className="font-semibold"><Pair end top={`${n(l.buy_due)} ${l.buy_uom}`} note={alsoUsed(l, l.due)} /></EntryCell>
            <EntryCell end><EntryNumber label={`Received ${l.item.description}`} unit={l.buy_uom} value={got[l.id] ?? ''} error={it.bad[`got${l.id}`] ?? (k === 0 ? it.bad.lines : undefined)} onValue={(v) => { setGot({ ...got, [l.id]: v }); const { [l.id]: _, ...rest } = real; setReal(rest) }} /></EntryCell>
            {two && <EntryCell end>{l.buy_uom === l.item.uom ? <Dash /> : <EntryNumber label={`Measured ${l.item.description}`} unit={l.item.uom} places={places(l.item.uom)} disabled={!some(l)} value={real[l.id] ?? (some(l) ? String(usual(l)) : '')} error={it.bad[`real${l.id}`]} onValue={(v) => setReal({ ...real, [l.id]: v })}
              note={some(l) && real[l.id] != null && Math.abs(Number(real[l.id]) - usual(l)) > usual(l) * 0.1 ? <span className="font-medium text-warning">Usually {n(usual(l))}</span> : undefined} />}</EntryCell>}</TableRow>)}
        </EntryTable>{two && <p className="mt-7 text-xs text-muted-foreground">Arrived now is what the vendor wrote on the challan. Measured is what it really is in the unit you use. It is filled in for you: change it when you counted or measured something else.</p>}</Part>
        <Part title="Papers"><div className="grid items-start gap-4 @lg/page:grid-cols-2 @4xl/page:grid-cols-3">{input('received_on', 'Received on', 'date')}{input('challan_no', 'Delivery challan number')}{input('challan_date', 'Challan date (optional)', 'date')}{input('invoice_no', 'Invoice number (optional)')}{input('invoice_date', 'Invoice date', 'date')}<Field label="Invoice amount, ₹" error={it.bad.invoice_amount}><NumberInput places={2} value={f.invoice_amount} onValue={(invoice_amount) => setF({ ...f, invoice_amount })} /></Field></div>
          <p className="mt-3 text-xs text-muted-foreground">Enter the challan, the invoice or both. The invoice can also be added later.</p></Part>
        <PageBar of={it} sum={due.some(some) && `${plural(due.filter(some).length, 'material')} arrived`}>Save inward</PageBar></Form>}
    </Page>
  )
}

interface Room { id: number; item: ItemRef; kept: number; free: number; most: number }
/** One slip for everything a project takes. What is kept for the project is listed at once, other material can be added. */
export function Outward({ item = '', project: first = '' }: { item?: string; project?: string }) {
  const { finish } = useDesk(), [project, setProject] = React.useState(first), [more, setMore] = React.useState<string[]>(item ? [item] : []), [got, setGot] = React.useState<Record<string, string>>({}), [remarks, setRemarks] = React.useState('')
  const ask = `issues/?project=${project}&items=${more.join(',')}`, room = useQuery({ queryKey: [ask, project], queryFn: () => call<Room[]>('GET', ask), enabled: !!project, placeholderData: (old, q) => (q?.queryKey[1] === project ? old : undefined) })
  const place = (r: Room) => more.indexOf(String(r.id)), rows = project ? [...(room.data ?? [])].sort((a, b) => Number(b.kept > 0) - Number(a.kept > 0) || place(a) - place(b)) : [], given = rows.filter((r) => Number(got[r.id]) > 0)
  const it = useSave({ project, more, got, remarks }, { ...(!project && { project: 'Pick a project.' }), ...(project && !given.length && { lines: 'Enter how much goes out of at least one material.' }), ...Object.fromEntries(given.filter((r) => Number(got[r.id]) > r.most).map((r) => [`got${r.id}`, `Only ${n(r.most)} ${r.item.uom} can go out.`])) })
  // A material that was just added is the next thing to type.
  const added = React.useRef(first && item), here = rows.map((r) => r.id).join()
  React.useEffect(() => { const field = added.current && it.form.current?.querySelector<HTMLElement>(`[data-item="${added.current}"]`); if (field) { added.current = ''; toField(field) } }, [here, more, it.form])
  const add = (id: string) => { if (!id) return; added.current = id; setMore(more.includes(id) ? [...more] : [...more, id]) }
  const submit = async () => {
    const made = await send<{ reference: string }>('POST', 'issues/', { project, remarks, lines: given.map((r) => ({ item: r.id, quantity: got[r.id] })) })
    toast.success(`Outward saved as ${made.reference}`, plural(given.length, 'material')); finish('outward')
  }
  return (
    <Page title="Outward" note="Give material to a project. Material reserved for the project is used first, then free stock.">
      <Form of={it} start={!first} onSave={submit} className="grid gap-4">
        <Part title="Who gets it"><div className="grid items-start gap-4 @lg/page:grid-cols-2"><Field label="Project" error={it.bad.project}><ProjectPicker value={project} onChange={(id) => { setProject(id); setGot({}) }} /></Field><Field label="Remarks (optional)"><Input data-skip value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field></div></Part>
        <Part title="What goes out" more={rows.some((r) => r.kept > 0) && <Button type="button" variant="outline" size="xs" onClick={() => setGot({ ...got, ...Object.fromEntries(rows.filter((r) => r.kept > 0).map((r) => [r.id, String(Math.min(r.kept, r.most))])) })}>Give everything reserved</Button>}>
          {!project ? <None>Pick the project first. Material reserved for it is then listed here.</None> : room.isError ? <Note tone="danger">{room.error.message}</Note> : !room.data ? <None>Looking up the stock</None> : <EntryTable heads={[{ label: 'Material' }, { label: 'Reserved for it', end: true, wide: true }, { label: 'Free', end: true, wide: true }, { label: 'Can go out', end: true }, { label: 'Give now', end: true }, { label: <span className="sr-only">Remove</span>, wide: true }]}>
            {rows.map((r) => <TableRow key={r.id} className="hover:bg-transparent"><EntryCell><EntryItem title={r.item.description} note={r.item.code} /></EntryCell><EntryCell wide end>{r.kept ? n(r.kept) : <Dash />}</EntryCell><EntryCell wide end>{r.free ? n(r.free) : <Dash />}</EntryCell><EntryCell end className="font-semibold">{n(r.most)} {r.item.uom}</EntryCell>
              <EntryCell end><EntryNumber data-item={r.id} label={`Give ${r.item.description}`} unit={r.item.uom} value={got[r.id] ?? ''} error={it.bad[`got${r.id}`]} onValue={(v) => setGot({ ...got, [r.id]: v })} /></EntryCell>
              <EntryCell wide className="w-10">{!r.kept && <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${r.item.description}`} onClick={() => { setMore(more.filter((x) => x !== String(r.id))); setGot({ ...got, [r.id]: '' }) }}><XIcon /></Button>}</EntryCell></TableRow>)}
            <TableRow className="hover:bg-transparent"><EntryCell colSpan={6}><span className="flex flex-wrap items-center gap-3">{it.bad.lines ? <span className="flex-1 text-xs font-medium text-destructive">{it.bad.lines}</span> : <span className="flex-1 text-[13px] text-muted-foreground">{rows.length ? '' : 'Nothing is reserved for this project. Add what it needs from free stock.'}</span>}<span className="w-full sm:w-72"><ItemPicker value="" placeholder="Add other material" onPicked={() => {}} onChange={add} /></span></span></EntryCell></TableRow>
          </EntryTable>}</Part>
        <PageBar of={it} sum={given.length > 0 && `${plural(given.length, 'material')} for one slip`}>Save outward</PageBar>
      </Form>
    </Page>
  )
}

/** What the store may do with the picked item, shown before they save. */
function Position({ values, kind }: { values: Values; kind: keyof typeof STORE }) {
  const id = values.item as string, { data: i } = useApi<ItemDetail>(`items/${id}/`, !!id)
  if (!id || !i) return null
  return kind === 'count' ? <Note tone="plain">System shows {n(i.usable)} {i.uom} usable. Pending and rejected material is not part of the count.</Note> : <div className="@container/page"><StockBar stock={i} uom={i.uom} /></div>
}
const STORE = {
  return: { title: 'Return from project', note: 'Unused material that was issued earlier goes back to free stock.', path: 'returns/', button: 'Record return', done: 'Return recorded' },
  count: { title: 'Count an item', note: 'Count what is physically here. A difference waits for an authorised person.', path: 'counts/', button: 'Save count', done: 'Count saved' },
} as const
export function StoreForm({ kind }: { kind: keyof typeof STORE }) {
  const { finish } = useDesk(), f = STORE[kind]
  return (
    <Page title={f.title} note={f.note}>
      <SmartForm start title={kind === 'count' ? 'What you counted' : 'What came back'} button={f.button} aside={(v) => <Position values={v} kind={kind} />}
        fields={kind === 'count' ? [{ name: 'item', label: 'Item', type: 'item' }, { name: 'counted', label: 'Counted quantity', type: 'qty' }, { name: 'reason', label: 'Reason for a difference', type: 'area', optional: true }]
          : [{ name: 'item', label: 'Item', type: 'item' }, { name: 'project', label: 'Project', type: 'project' }, { name: 'quantity', label: 'Quantity', type: 'qty' }, { name: 'remarks', label: 'Why it came back', type: 'area' }]}
        onSubmit={async (v) => { const made = await send<Count & { reference: string }>('POST', f.path, v); toast.success(f.done, made.reference ?? made.status_name); finish(kind === 'count' ? 'counts' : 'outward') }} />
    </Page>
  )
}
