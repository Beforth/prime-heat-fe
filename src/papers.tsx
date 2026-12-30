import * as React from 'react'

import { useApi, type Desk, type Grn, type OrderDetail } from './api'
import logo from './assets/logo.webp'
import { AmountWords } from './components/ui/amount-words'
import { formatCurrency } from './components/ui/format'
import { PrintSheet } from './components/ui/print-sheet'
import { cn } from './lib/utils'
import { Load, Page, formatDay, n, useItems, useVendors } from './parts'

// What leaves the office on paper: the Purchase Order for the vendor and the GRN for the file.

const day = (d: string | null | undefined) => (d ? formatDay(d, { day: 'numeric', month: 'short', year: 'numeric' }) : '')
const rupees = (value: number) => formatCurrency(value, { decimals: 2 })
const Lines = ({ of }: { of: string }) => of.split('|').map((x, i) => <span key={i} className="block">{x.trim()}</span>)

/** The head of every paper: the company, what this is, and its number. What the settings leave empty is not printed. */
export function Head({ title, facts }: { title: string; facts: [string, React.ReactNode][] }) {
  const desk = useApi<Desk>('desk/').data
  return (
    <div className="flex items-start justify-between gap-6 border-b-2 border-foreground pb-4">
      <div><img src={logo} alt="" className="h-11 w-auto" /><p className="mt-2 text-sm font-semibold">{desk?.company}</p>
        <p className="text-xs">{desk?.letterhead.address && <Lines of={desk.letterhead.address} />}{desk?.letterhead.gstin && <span className="block">GSTIN {desk.letterhead.gstin}</span>}</p></div>
      <div className="text-end"><p className="text-xl font-semibold tracking-tight">{title}</p>
        <table className="ms-auto mt-2 text-xs"><tbody>{facts.filter(([, value]) => value).map(([label, value]) => <tr key={label}><td className="pe-4 text-start text-muted-foreground">{label}</td><td className="text-end font-medium">{value}</td></tr>)}</tbody></table></div>
    </div>
  )
}
const Signs = ({ of }: { of: [string, string?][] }) => <div className="mt-16 flex justify-between gap-8 text-xs">{of.map(([label, name]) => <div key={label} className="min-w-40 border-t border-foreground pt-1.5"><p className="font-medium">{label}</p>{name && <p className="text-muted-foreground">{name}</p>}</div>)}</div>
interface Column { head: string; end?: boolean; className?: string }
const Rows = ({ cols, rows, foot }: { cols: Column[]; rows: React.ReactNode[][]; foot?: React.ReactNode }) => (
  <table className="mt-5 w-full border-collapse text-[12px]">
    <thead><tr className="border-y border-foreground">{cols.map((c) => <th key={c.head} className={cn('px-1.5 py-1.5 text-start font-semibold', c.end && 'text-end', c.className)}>{c.head}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i} className="border-b">{r.map((cell, k) => <td key={k} className={cn('px-1.5 py-1.5 align-top', cols[k]!.end && 'text-end whitespace-nowrap tabular-nums')}>{cell}</td>)}</tr>)}{foot}</tbody>
  </table>
)
/** A paper that must not be taken for a valid one says so. */
const Mark = ({ children }: { children: React.ReactNode }) => <p className="mt-4 border-2 border-destructive px-3 py-2 text-sm font-semibold text-destructive">{children}</p>

function OrderPaper({ o }: { o: OrderDetail }) {
  const items = useItems().data, vendor = useVendors(o.total != null).data?.find((v) => v.id === o.vendor.id), terms = useApi<Desk>('desk/').data?.letterhead.terms, priced = o.total != null
  return (
    <PrintSheet title={`${o.number} ${o.vendor.name}`} header={<Head title="Purchase Order" facts={[['Order no.', o.number], ['Date', day(o.created_at)], ['Deliver by', day(o.expected_on)]]} />}>
      {o.status === 'awaiting' && <Mark>Draft. This order is not approved yet.</Mark>}{o.status === 'cancelled' && <Mark>Cancelled. {o.end_reason}</Mark>}
      <p className="text-xs text-muted-foreground">To</p><p className="text-sm font-semibold">{o.vendor.name}</p>
      <p className="text-xs">{[vendor?.contact, vendor?.phone, vendor?.email].filter(Boolean).join(', ')}{vendor?.gstin && <span className="block">GSTIN {vendor.gstin}</span>}</p>
      <Rows cols={[{ head: 'No.' }, { head: 'Material' }, { head: 'Item Code' }, { head: 'Quantity', end: true }, ...(priced ? [{ head: 'Rate', end: true }, { head: 'Amount', end: true }] : [])]}
        rows={o.lines.map((l, i) => { const about = items?.find((x) => x.id === l.item.id)?.specification; return [i + 1, <><span className="font-medium">{l.item.description}</span>{about && <span className="block text-muted-foreground">{about}</span>}</>, l.item.code, `${n(l.quantity)} ${l.item.uom}`, ...(priced ? [rupees(l.rate!), rupees(l.quantity * l.rate!)] : [])] })}
        foot={priced && <tr className="border-b-2 border-foreground font-semibold"><td colSpan={5} className="px-1.5 py-2 text-end">Total</td><td className="px-1.5 py-2 text-end tabular-nums">{rupees(o.total!)}</td></tr>} />
      {priced && <AmountWords value={o.total!} system="indian" className="mt-3 text-xs" />}
      {o.remarks && <p className="mt-4 text-xs"><span className="font-semibold">Remarks: </span>{o.remarks}</p>}
      {terms && <div className="mt-4 text-xs"><p className="font-semibold">Terms</p><Lines of={terms} /></div>}
      <Signs of={[['Prepared by', o.created_by], ['Approved by', o.approved_by ?? undefined], ['Authorised signature']]} />
    </PrintSheet>
  )
}

const GrnPaper = ({ g }: { g: Grn }) => (
  <PrintSheet title={`${g.number} ${g.vendor.name}`} header={<Head title="Goods Received Note" facts={[['GRN no.', g.number], ['Received on', day(g.received_on)], ['Order no.', g.po.number], ['Challan', [g.challan_no, day(g.challan_date)].filter(Boolean).join(', ')], ['Invoice', [g.invoice_no, day(g.invoice_date)].filter(Boolean).join(', ')]]} />}>
    {g.cancelled && <Mark>Cancelled. {g.cancel_reason}</Mark>}
    <p className="text-xs text-muted-foreground">From</p><p className="text-sm font-semibold">{g.vendor.name}</p>
    <Rows cols={[{ head: 'No.' }, { head: 'Material' }, { head: 'Item Code' }, { head: 'Received', end: true }, { head: 'Approved', end: true }, { head: 'Rejected', end: true }, { head: 'Remarks' }]}
      rows={g.lines.map((l, i) => { const open = l.status === 'pending'; return [i + 1, <span key="m" className="font-medium">{l.item.description}</span>, l.item.code, `${n(l.quantity)} ${l.item.uom}`, open ? '' : n(l.approved), open ? '' : n(l.rejected), open ? 'Not checked yet' : l.remarks] })} />
    <Signs of={[['Received by', g.created_by], ['Checked by', [...new Set(g.lines.map((l) => l.inspected_by).filter(Boolean))].join(', ') || undefined], ['Store in charge']]} />
  </PrintSheet>
)

const ABOUT = 'This is how it looks on paper. In the print window you can also save it as a PDF.'
const OrderPrint = ({ id }: { id: number }) => <Load query={useApi<OrderDetail>(`orders/${id}/`)}>{(o) => <Page title={`Print ${o.number}`} note={ABOUT}><OrderPaper o={o} /></Page>}</Load>
const GrnPrint = ({ id }: { id: number }) => <Load query={useApi<Grn>(`grns/${id}/`)}>{(g) => <Page title={`Print ${g.number}`} note={ABOUT}><GrnPaper g={g} /></Page>}</Load>
export const Paper = ({ kind, id }: { kind: string; id: number }) => (kind === 'grn' ? <GrnPrint id={id} /> : <OrderPrint id={id} />)
