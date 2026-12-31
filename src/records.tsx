import * as React from 'react'

import { call, may, queryClient, send, useApi, type Grn, type GrnLine, type IndentDetail, type ItemDetail, type Movement, type OrderDetail, type User } from './api'
import { Badge } from './components/ui/badge'
import { Button } from './components/ui/button'
import { dayGap, plural } from './components/ui/format'
import { CheckIcon, FileIcon, PaperclipIcon, PrinterIcon, TruckIcon } from './components/ui/icons'
import { Input } from './components/ui/input'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from './components/ui/table'
import { toast } from './components/ui/toast'
import { allSaved } from './guard'
import { Dash, EntryCell, EntryItem, EntryNumber, EntryTable, Listing, Pair, Two, boxedFrame, headCell, type Col } from './listing'
import { HistoryPart, itemBody, useItemFields, late, lineTone, orderTone, sees } from './lists'
import { Bar, Columns, Facts, Form, FormButton, Journey, Load, None, Note, Page, Part, Row, SaveBar, StockBar, formatDay, link, money, n, reason, today, useDesk, useSave, when, type Nav } from './parts'
import { cn } from './lib/utils'
import { BillPart } from './payments'
import { Change, RatesPart, rate } from './rates'
import { alsoUsed, conversion } from './units'

const opensVendor = (user: User) => may(user, 'view_vendors') && may(user, 'view_prices')
const near = (day: string) => { const d = dayGap(today(), day); return d < 0 ? `${plural(-d, 'day')} late` : d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `In ${d} days` }
const Go = ({ to, nav, children }: { to: string; nav: Nav; children: React.ReactNode }) => <button type="button" className={link} onClick={() => nav.go(to)}>{children}</button>

const change = (value: number, tone = '') => (value ? <b className={cn('font-semibold', value > 0 ? tone || 'text-success' : '')}>{value > 0 && '+'}{n(value)}</b> : <Dash />)
const HISTORY: Col<Movement>[] = [
  { head: 'Reference', cell: (m) => m.reference }, { head: 'Date', cell: (m) => when(m.at) }, { head: 'What happened', cell: (m) => (m.kind === 'issue' ? 'Outward' : m.kind === 'receipt' ? 'Inward' : m.kind_name) }, { head: 'Project', cell: (m) => m.project?.code ?? <Dash /> },
  { head: 'Usable stock', end: true, cell: (m) => change(m.usable) }, { head: 'In quality check', end: true, cell: (m) => change(m.pending, 'text-warning') }, { head: 'Rejected', end: true, cell: (m) => change(m.rejected, 'text-destructive') },
  { head: 'Remarks', cell: (m) => (m.remarks ? <span className="block max-w-56 truncate" title={m.remarks}>{m.remarks}</span> : <Dash />) }, { head: 'Entered by', cell: (m) => m.user },
]

export function ItemPage({ id, nav, jump }: { id: number; nav: Nav; jump?: boolean }) {
  const query = useApi<ItemDetail>(`items/${id}/`), { user } = useDesk(), fields = useItemFields(query.data)
  return <Load query={query}>{(i) => {
    const low = i.min_level > 0 && i.available <= i.min_level
    return (
      <Page title={i.description} record={i.code} facts={<>{i.code}{i.specification && `, ${i.specification}`}{i.average_cost != null && `, average cost ${money(i.average_cost)} per ${i.uom}`}{i.buy_uom && `. Bought in ${i.buy_uom}, ${conversion(i)}`}</>} act={<>
        {sees(user) && <Button variant="outline" onClick={() => document.getElementById('rates')?.scrollIntoView({ behavior: 'smooth' })}>See rates</Button>}
        {may(user, 'make_requests') && <Button variant="outline" onClick={() => nav.go(`new:indent:${id}`)}>Buy this</Button>}
        {may(user, 'make_outward') && <Button variant="outline" onClick={() => nav.go(`new:issue:${id}`)}>Outward</Button>}
        {may(user, 'edit_items') && <FormButton label="Edit item" title={i.code} fields={[...fields, { name: 'active', label: 'Active', type: 'check' }]} button="Save" done="Item saved"
          initial={{ code: i.code, description: i.description, specification: i.specification, uom: i.uom, buy_uom: i.buy_uom, buy_part: String(i.buy_part), use_part: String(i.use_part), min_level: String(i.min_level), max_level: String(i.max_level), unidentified: i.unidentified, active: i.active }} onSubmit={(v) => send('PATCH', `items/${id}/`, itemBody(v))} />}
      </>}>
        {i.unidentified && <Note>This stock is not identified yet. The administrator can give it its proper Item Code, and its history stays.</Note>}
        <Part title="Stock now"><div className="grid items-center gap-x-10 gap-y-5 @3xl/page:grid-cols-[auto_minmax(0,1fr)]"><div className="@3xl/page:max-w-56"><p className={cn('text-5xl font-semibold tracking-tight tabular-nums', i.available < 0 && 'text-destructive')}>{n(i.available)}<span className="ms-2 text-xl font-medium text-muted-foreground">{i.uom}</span></p>
          <p className="mt-1 text-[13px] text-muted-foreground">free to use, out of {n(i.usable)} usable{low && <span className="font-medium text-warning">. At or below the minimum of {n(i.min_level)}</span>}{i.available < 0 && '. More is reserved than is here, release a reservation'}</p></div>
        <StockBar stock={i} uom={i.uom} /></div></Part>
        {(may(user, 'view_requests') || may(user, 'view_orders')) && <div className="grid grid-cols-1 gap-x-10 gap-y-6 @3xl/page:grid-cols-2">
          <Part title="Reserved for">{i.reservations.length ? <ul>{i.reservations.map((r) => <li key={r.id} className="flex items-center gap-3 border-t py-2.5 first:border-0"><span className="min-w-0 flex-1 text-sm"><span className="font-medium">{r.project.code}</span><span className="block text-xs text-muted-foreground"><Go to={`indent:${r.indent.id}`} nav={nav}>{r.indent.number}</Go></span></span><span className="text-sm font-semibold tabular-nums">{n(r.remaining)}</span>
            {may(user, 'make_requests') && <FormButton label="Release" size="sm" variant="ghost" title={`Release from ${r.project.code}`} note="Released stock becomes free for anyone." fields={[{ name: 'quantity', label: `Quantity, ${i.uom}`, type: 'qty' }, ...reason]} initial={{ quantity: String(r.remaining) }} done="Released" onSubmit={(v) => send('POST', `reservations/${r.id}/release/`, v)} />}</li>)}</ul> : <None>Nothing is reserved.</None>}</Part>
          <Part title="On order">{i.incoming.length ? <ul className="-mx-3">{i.incoming.map((o, k) => <Row key={k} onClick={() => nav.go(`order:${o.po.id}`)} title={o.vendor} note={`${o.po.number}${o.status === 'awaiting' ? ', waits for approval' : ''}`} end={n(o.due)} endNote={late(o.expected_on, today())} tone={o.expected_on < today() ? 'font-medium text-destructive' : undefined} />)}</ul> : <None>Nothing is on order.</None>}</Part>
        </div>}
        {sees(user) && <RatesPart id={id} jump={jump} />}
        <Part title="Stock history"><Listing<Movement> id={`history:${id}`} path={`movements/?item=${id}`} cols={HISTORY} filters={['dates']} open={(m) => (m.grn ? `grn:${m.grn}` : undefined)} empty="No movement yet." /></Part>
        <HistoryPart about={`item:${id}`} />
      </Page>
    )
  }}</Load>
}

export function IndentPage({ id, nav }: { id: number; nav: Nav }) {
  const query = useApi<IndentDetail>(`indents/${id}/`), { user } = useDesk()
  return <Load query={query}>{(i) => { const u = i.item.uom, held = i.reservations.reduce((a, r) => a + r.remaining, 0), used = i.reservations.reduce((a, r) => a + r.issued, 0); return (
    <Page title={`${n(i.quantity)} ${u} ${i.item.description}`} record={i.number} facts={<>{i.number}. <Go to={`item:${i.item.id}`} nav={nav}>See the item</Go></>} act={<><Button data-print variant="outline" onClick={() => nav.go(`paper:indent:${id}`)}><PrinterIcon />Print</Button>{may(user, 'make_requests') && i.status === 'to_buy' && <FormButton label="Rest not needed" title={`${n(i.to_buy)} ${u} not needed any more`} note="It will not be bought. What is reserved or on order stays." fields={reason} button="Do not buy the rest" done="The rest will not be bought" onSubmit={(v) => send('POST', `indents/${id}/waive/`, v)} />}{may(user, 'make_requests') && i.status !== 'cancelled' &&
      <FormButton label="Cancel indent" title={`Cancel ${i.number}`} note="Stock still reserved for it becomes free. Orders already placed stay open and go to general stock." fields={reason} danger done="Indent cancelled" onSubmit={(v) => send('POST', `indents/${id}/cancel/`, v)} />}</>}>
      <Columns side={<Part title="Request"><Facts rows={[['For', i.project ? `${i.project.code}, ${i.project.name}` : 'General stock'], ['Taken from stock', `${n(i.from_stock)} ${u}`], ['Coming from orders', `${n(i.orders.reduce((a, o) => a + o.quantity, 0))} ${u}`], ...(i.project ? [['Reserved for the project now', `${n(held)} ${u}`], ['Given to the project (outward)', `${n(used)} ${u}`]] as [string, string][] : []), ...(i.to_buy > 0 && i.status !== 'cancelled' ? [['Still to order', `${n(i.to_buy)} ${u}${i.item.buy_uom && `, ${n(i.to_order)} ${i.item.buy_uom}`}`]] as [string, string][] : []), ...(i.waived ? [['Not needed any more', `${n(i.waived)} ${u}`]] as [string, string][] : []), ['Required by', i.required_by && formatDay(i.required_by)], ['Raised by', `${i.created_by}, ${when(i.created_at)}`], ...(i.remarks ? [['Remarks', i.remarks]] as [string, string][] : [])]} /></Part>}>
      {i.status === 'cancelled' ? <Note tone="plain">This indent is cancelled.</Note> : <Journey next={i.next} here={`indent:${id}`} nav={nav} />}
      {i.warned && <Part title="Duplicate purchase warning"><p className="text-sm">When this was raised, {n(i.seen_available)} {u} was available and {n(i.seen_on_order)} {u} was on order. {i.override_reason ? <>It was bought anyway. Reason: <span className="font-medium">{i.override_reason}</span></> : 'The suggested quantities were followed.'}</p></Part>}
      {i.orders.length > 0 && <Part title="Orders"><ul className="-mx-3">{i.orders.map((o, k) => <Row key={k} onClick={() => nav.go(`order:${o.id}`)} title={o.number} end={`${n(o.quantity)} ${u}`} endNote={`${n(o.fulfilled)} arrived and approved`} />)}</ul></Part>}
      <HistoryPart about={`indent:${id}`} />
      </Columns>
    </Page>
  ) }}</Load>
}

export function OrderPage({ id, nav }: { id: number; nav: Nav }) {
  const query = useApi<OrderDetail>(`orders/${id}/`), { user } = useDesk(), [busy, setBusy] = React.useState(false)
  const approve = async () => { setBusy(true); try { await send('POST', `orders/${id}/approve/`); toast.success('Order approved') } catch (e) { toast.error((e as Error).message) } setBusy(false) }
  return <Load query={query}>{(o) => { const live = o.status === 'awaiting' || o.status === 'open', received = o.lines.some((l) => l.received > 0); return (
    <Page title={`Order to ${o.vendor.name}`} record={o.number} facts={o.number} act={<>
      <Badge variant={orderTone(o)} className="self-center">{o.status_name}</Badge>
      <Button data-print variant="outline" onClick={() => nav.go(`paper:order:${id}`)}><PrinterIcon />Print</Button>
      {may(user, 'make_inward') && o.status === 'open' && o.due > 0 && o.next?.stage !== 2 && <Button variant="outline" onClick={() => nav.go(`receive:${id}`)}><TruckIcon />Enter inward</Button>}
      {may(user, 'approve_orders') && o.status === 'awaiting' && <Button loading={busy} onClick={() => void approve()}><CheckIcon />Approve</Button>}
      {may(user, 'make_orders') && live && o.due > 0 && <>
        <FormButton label="Change date" title={`${o.number} delivery`} fields={[{ name: 'expected_on', label: 'Expected on', type: 'date' }, { name: 'remarks', label: 'Remarks', type: 'area', optional: true }]} initial={{ expected_on: o.expected_on, remarks: o.remarks }} button="Save" done="Order updated" onSubmit={(v) => send('PATCH', `orders/${id}/`, v)} />
        <FormButton label={received ? 'Close order' : 'Cancel order'} title={`${received ? 'Close' : 'Cancel'} ${o.number}`} note="What was not delivered goes back to its indents as still to buy." fields={reason} danger done={received ? 'Order closed' : 'Order cancelled'} onSubmit={(v) => send('POST', `orders/${id}/end/`, v)} /></>}
    </>}>
      <Columns side={<>
        <Part title="Order"><Facts rows={[['Vendor', opensVendor(user) ? <Go to={`vendor:${o.vendor.id}`} nav={nav}>{o.vendor.name}</Go> : o.vendor.name], ['Expected', <span className={cn(live && o.due > 0 && o.expected_on < today() && 'text-destructive')}>{formatDay(o.expected_on, { day: 'numeric', month: 'short', year: 'numeric' })}{live && o.due > 0 && Math.abs(dayGap(today(), o.expected_on)) < 60 && <span className="block text-xs font-normal">{near(o.expected_on)}</span>}</span>],
          ...(o.total != null ? [['Total', money(o.total)]] as [string, React.ReactNode][] : []), ['Raised by', o.created_by], ['Raised on', when(o.created_at)], ['Approved by', o.approved_by ?? 'Not yet'], ...(o.remarks ? [['Remarks', o.remarks]] as [string, React.ReactNode][] : [])]} /></Part>
        {o.indents.length > 0 && <Part title="Ordered for" more={o.indents.length > 1 ? n(o.indents.length) : undefined}><ul className="-mx-3 -my-2">{o.indents.map((i) => <Row key={i.id} onClick={() => nav.go(`indent:${i.id}`)} title={i.project ?? 'General stock'} note={i.number} />)}</ul></Part>}
        {o.grns.length > 0 && <Part title="Received" more={o.grns.length > 1 ? n(o.grns.length) : undefined}><ul className="-mx-3 -my-2">{o.grns.map((g) => <Row key={g.id} onClick={() => nav.go(`grn:${g.id}`)} title={g.number} end={formatDay(g.received_on)} endNote={g.cancelled ? 'Cancelled' : undefined} />)}</ul></Part>}
      </>}>
      <Journey next={o.next} here={`order:${id}`} nav={nav} />
      {o.end_reason && <Note tone="plain">{o.status_name}. {o.end_reason}</Note>}
      <Part title="Material"><div className={cn(boxedFrame, '-m-4')}><Table wrapperClassName="overflow-visible">
        <TableHeader><TableRow className="hover:bg-transparent">{['Material', 'Ordered', 'Received', 'To come', 'Progress', ...(o.total != null ? ['Rate', 'Last time', 'Amount'] : [])].map((h) => <TableHead key={h} scope="col" className={cn(headCell, h !== 'Material' && h !== 'Progress' && 'text-end')}>{h}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{o.lines.map((l) => { const here = l.received - l.returned, num = 'whitespace-nowrap px-2.5 py-1.5 text-end align-top tabular-nums'; return (
          <TableRow key={l.id}><TableCell className="px-2.5 py-1.5 align-top"><Two className="max-w-80" title={<button type="button" className={link} onClick={() => nav.go(`item:${l.item.id}`)}>{l.item.description}</button>} note={l.item.code} />{l.excess_reason && <span className="text-xs text-warning">More than needed: {l.excess_reason}</span>}</TableCell>
            <TableCell className={num}><Pair end top={`${n(l.buy_quantity)} ${l.buy_uom}`} note={alsoUsed(l, l.planned)} /></TableCell><TableCell className={num}><Pair end top={n(l.buy_received)} note={alsoUsed(l, here)} /></TableCell><TableCell className={cn(num, 'font-semibold')}>{live && l.due > 0 ? <Pair end top={n(l.buy_due)} note={alsoUsed(l, l.due)} /> : 0}</TableCell><TableCell className="w-36 min-w-20 px-2.5 pt-3.5 align-top"><Bar done={here / l.quantity} tone={l.due > 0 ? 'bg-warning' : 'bg-success'} /></TableCell>
            {l.buy_rate != null && <><TableCell className={num}><Pair end top={rate(l.buy_rate)} note={l.buy_uom !== l.item.uom && `per ${l.buy_uom}`} /></TableCell><TableCell className={num}>{o.before[l.id] ? <><span className="block">{rate(o.before[l.id]!.rate)}</span><span className="block text-xs" title={`${o.before[l.id]!.vendor.name}, ${o.before[l.id]!.po.number}`}><Change of={o.before[l.id]!.change} /></span></> : <Dash />}</TableCell><TableCell className={cn(num, 'font-semibold')}>{money(l.amount!)}</TableCell></>}</TableRow>
        ) })}</TableBody>
        {o.total != null && <TableFooter><TableRow className="hover:bg-transparent"><TableCell colSpan={7} className="px-2.5">Total</TableCell><TableCell className="px-2.5 text-end font-semibold tabular-nums">{money(o.total)}</TableCell></TableRow></TableFooter>}
      </Table></div></Part>
      <HistoryPart about={`order:${id}`} />
      </Columns>
    </Page>
  ) }}</Load>
}

export function GrnPage({ id, nav }: { id: number; nav: Nav }) {
  const query = useApi<Grn>(`grns/${id}/`), { user } = useDesk()
  return <Load query={query}>{(g) => { const check = g.cancelled || !may(user, 'check_quality') ? [] : g.lines.filter((l) => l.status === 'pending'), rest = g.lines.filter((l) => !check.includes(l)); return (
    <Page title={`Inward from ${g.vendor.name}`} record={g.number} facts={g.number} act={<><Button data-print variant="outline" onClick={() => nav.go(`paper:grn:${id}`)}><PrinterIcon />Print</Button>{g.lines.some((l) => l.returned > 0) && <Button variant="outline" onClick={() => nav.go(`paper:return:${id}`)}><PrinterIcon />Return to vendor</Button>}{may(user, 'make_inward') && !g.cancelled && g.pending === g.lines.length &&
      <FormButton label="Cancel GRN" title={`Cancel ${g.number}`} note="Use this for a wrong entry. It stays in the register, and a reversing entry is added." fields={reason} danger done="GRN cancelled" onSubmit={(v) => send('POST', `grns/${id}/cancel/`, v)} />}</>}>
      <Columns side={<><BillPart grn={g} nav={nav} /><Part title="Delivery"><Facts rows={[['Vendor', opensVendor(user) ? <Go to={`vendor:${g.vendor.id}`} nav={nav}>{g.vendor.name}</Go> : g.vendor.name], ['Order', <Go to={`order:${g.po.id}`} nav={nav}>{g.po.number}</Go>], ['Received on', formatDay(g.received_on, { day: 'numeric', month: 'short', year: 'numeric' })], ['Entered by', g.created_by], ['Delivery challan', g.challan_no && `${g.challan_no}${g.challan_date ? `, ${formatDay(g.challan_date)}` : ''}`], ...(g.payment_status == null ? [['Invoice', g.invoice_no]] as [string, React.ReactNode][] : [])]} /></Part></>}>
      {g.cancelled && <Note tone="danger">This GRN is cancelled. {g.cancel_reason}</Note>}
      <Journey next={g.next} here={`grn:${id}`} nav={nav} />
      {check.length > 0 && <QualityCheck key={check.map((l) => l.id).join()} lines={check} />}
      {rest.length > 0 && <Part title="Material"><EntryTable heads={[{ label: 'Material' }, { label: 'Received', end: true }, { label: 'Approved', end: true }, { label: 'Rejected', end: true }, { label: 'Sent back', end: true, wide: true }, { label: 'Quality' }, { label: 'Checked by', wide: true }, { label: 'Remarks and reports', wide: true }, { label: <span className="sr-only">Actions</span> }]}>
        {rest.map((l) => <ReceiptLine key={l.id} line={l} live={!g.cancelled} nav={nav} />)}</EntryTable></Part>}
      <HistoryPart about={`grn:${id}`} />
      </Columns>
    </Page>
  ) }}</Load>
}

function ReceiptLine({ line: l, live, nav }: { line: GrnLine; live: boolean; nav: Nav }) {
  const { user } = useDesk(), left = l.rejected - l.returned, u = l.item.uom, qty = (value: number, tone?: string) => (l.status === 'pending' || !value ? <Dash /> : <span className={tone}>{n(value)}</span>)
  return (
    <TableRow className="hover:bg-transparent">
      <EntryCell><EntryItem title={<Go to={`item:${l.item.id}`} nav={nav}>{l.item.description}</Go>} note={l.item.code} /></EntryCell>
      <EntryCell end className="font-semibold"><Pair end top={`${n(l.quantity)} ${u}`} note={l.buy_uom !== u && `${n(l.buy_quantity)} ${l.buy_uom}`} /></EntryCell><EntryCell end>{qty(l.approved, 'text-success')}</EntryCell><EntryCell end>{qty(l.rejected, 'text-destructive')}</EntryCell><EntryCell wide end>{qty(l.returned)}</EntryCell>
      <EntryCell><Badge variant={lineTone[l.status]}>{l.status === 'pending' ? 'Waiting' : l.status_name}</Badge></EntryCell>
      <EntryCell wide>{l.inspected_by ? <Pair top={l.inspected_by} note={when(l.inspected_at!)} /> : <Dash />}</EntryCell>
      <EntryCell wide className="max-w-64 whitespace-normal">{l.remarks || (!l.files.length && <Dash />)}{l.files.length > 0 && <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-1">{l.files.map((f) => <a key={f.id} href={`/api/v1/files/${f.id}/`} className={cn(link, 'inline-flex max-w-52 items-center gap-1 text-xs')}><FileIcon className="size-3.5 shrink-0" /><span className="truncate">{f.name}</span></a>)}</span>}</EntryCell>
      <EntryCell end>{live && left > 0 && may(user, 'make_inward') && <FormButton size="sm" label={`Return ${n(left)} ${u} to vendor`} title="Return rejected material" fields={[{ name: 'quantity', label: `Quantity, ${u}`, type: 'qty' }, { name: 'reason', label: 'Reason or return challan', type: 'area' }, { name: 'replace', label: 'Vendor will send a replacement', type: 'check' }]} initial={{ quantity: String(left), replace: true }} button="Record return" done="Return recorded" onSubmit={(v) => send('POST', `grn-lines/${l.id}/return/`, v)} />}</EntryCell>
    </TableRow>
  )
}

/** Everything on a GRN that waits for a check, in one table. A row that is left empty stays waiting. */
function QualityCheck({ lines }: { lines: GrnLine[] }) {
  interface Checked { approved: string; remarks: string; files: File[] }
  const [rows, setRows] = React.useState<Record<number, Checked>>({}), row = (id: number): Checked => rows[id] ?? { approved: '', remarks: '', files: [] }, set = (id: number, part: Partial<Checked>) => setRows({ ...rows, [id]: { ...row(id), ...part } })
  const done = lines.filter((l) => row(l.id).approved !== ''), bad = (l: GrnLine) => l.quantity - Number(row(l.id).approved)
  const it = useSave(rows, {
    ...(!done.length && { lines: 'Enter the approved quantity of at least one material.' }),
    ...Object.fromEntries(done.flatMap((l) => [...(bad(l) < 0 || Number(row(l.id).approved) < 0 ? [[`approved${l.id}`, `Enter 0 to ${n(l.quantity)}.`]] : []), ...(bad(l) > 0 && !row(l.id).remarks.trim() ? [[`remarks${l.id}`, 'Write why material is rejected.']] : [])])) })
  const submit = async () => {
    let saved = 0
    for (const l of done) {
      const body = new FormData(), { approved, remarks, files } = row(l.id)
      body.set('approved', approved); body.set('remarks', remarks); files.forEach((f) => body.append('files', f))
      try { await call('POST', `grn-lines/${l.id}/inspect/`, body); saved++ } catch (e) {
        const said = `${l.item.description}: ${(e as Error).message}`
        // Those before it are saved and leave the table, so the message has to outlive the form.
        if (saved) { toast.error(said, `${plural(saved, 'material')} before it ${saved === 1 ? 'is' : 'are'} saved.`); allSaved(); await queryClient.invalidateQueries() }
        throw new Error(said)
      }
    }
    toast.success('Quality check saved', plural(saved, 'material')); allSaved(); await queryClient.invalidateQueries()
  }
  return (
    <Form of={it} onSave={submit} className="grid gap-4">
      <Part title="Quality check" more={<Button type="button" variant="outline" size="xs" onClick={() => setRows({ ...rows, ...Object.fromEntries(lines.map((l) => [l.id, { ...row(l.id), approved: String(l.quantity) }])) })}>Approve everything</Button>}>
        <EntryTable heads={[{ label: 'Material' }, { label: 'Received', end: true }, { label: 'Approved', end: true }, { label: 'Rejected', end: true }, { label: 'Remarks' }, { label: 'Report or photos' }]}>
          {lines.map((l, k) => { const x = row(l.id), out = x.approved === '' ? 0 : Math.max(0, bad(l)), wrong = it.bad[`remarks${l.id}`]; return <TableRow key={l.id} className="hover:bg-transparent">
            <EntryCell><EntryItem title={l.item.description} note={l.item.code} /></EntryCell><EntryCell end className="font-semibold">{n(l.quantity)} {l.item.uom}</EntryCell>
            <EntryCell end><EntryNumber label={`Approved ${l.item.description}`} unit={l.item.uom} className="w-16 px-2 @2xl/page:w-24" value={x.approved} error={it.bad[`approved${l.id}`] ?? (k === 0 ? it.bad.lines : undefined)} onValue={(approved) => set(l.id, { approved })} /></EntryCell>
            <EntryCell end className={cn(out > 0 && 'font-semibold text-destructive')}>{out ? n(out) : <Dash />}</EntryCell>
            <EntryCell><Input aria-label={`Remarks on ${l.item.description}`} aria-invalid={wrong ? true : undefined} className="w-full min-w-44" placeholder={out ? 'Why it is rejected' : ''} value={x.remarks} onChange={(e) => set(l.id, { remarks: e.target.value })} />{wrong && <span className="mt-1 block text-xs font-medium text-destructive">{wrong}</span>}</EntryCell>
            <EntryCell><label className="inline-flex h-(--control-h) cursor-pointer items-center gap-2 rounded-md border px-2.5 text-[13px] whitespace-nowrap hover:bg-muted has-focus-visible:ring-2 has-focus-visible:ring-ring"><PaperclipIcon className="size-4" />{x.files.length ? plural(x.files.length, 'file') : 'Add'}<input data-skip type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp" aria-label={`Report or photos of ${l.item.description}`} className="sr-only" onChange={(e) => set(l.id, { files: [...(e.target.files ?? [])] })} /></label></EntryCell>
          </TableRow> })}
        </EntryTable></Part>
      <p className="text-xs text-muted-foreground">What you do not approve is recorded as rejected and kept out of usable stock. Leave a row empty to check it later. Files: PDF, JPG, PNG or WebP, up to 10 MB each.</p>
      <SaveBar of={it}>Save quality check</SaveBar>
    </Form>
  )
}
