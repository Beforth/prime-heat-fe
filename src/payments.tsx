import { may, send, type Grn } from './api'
import { Badge } from './components/ui/badge'
import { Button } from './components/ui/button'
import { dayGap, dayPlus, plural } from './components/ui/format'
import { PrinterIcon } from './components/ui/icons'
import { cn } from './lib/utils'
import { Bar, Facts, FormButton, Part, formatDay, money, reason, today, useDesk, type FieldSpec, type Nav } from './parts'

// What a vendor is owed for one delivery: the invoice first, then each payment as Accounts makes it.

type Tone = 'default' | 'success' | 'warning' | 'danger' | 'info'
const full = (day: string) => formatDay(day, { day: 'numeric', month: 'short', year: 'numeric' })
/** Where a bill stands, in words. */
// oxlint-disable-next-line react/only-export-components
export const billState = (g: Grn): [string, Tone] => {
  const gap = g.due_on ? dayGap(today(), g.due_on) : Infinity
  if (g.payment_status === 'paid') return ['Paid', 'success']
  if (g.payment_status === 'awaited') return ['Invoice missing', 'info']
  return gap < 0 ? [`${plural(-gap, 'day')} late`, 'danger'] : gap <= 7 ? [gap === 0 ? 'Due today' : `Due in ${plural(gap, 'day')}`, 'warning'] : ['Not due yet', 'default']
}

type Look = { grn: Grn; size?: 'sm'; variant?: 'outline' | 'primary' | 'ghost' }
/** Enters the vendor's invoice, or corrects it. */
export const InvoiceButton = ({ grn: g, size, variant }: Look) => {
  const paid = g.amount_paid ?? 0, fields: FieldSpec[] = [
    { name: 'invoice_no', label: 'Invoice number', hint: 'As printed on the vendor\'s invoice.' }, { name: 'invoice_date', label: 'Invoice date', type: 'date' },
    { name: 'invoice_amount', label: 'Invoice amount, ₹', type: 'money', hint: g.worth ? `The full amount with tax. This material comes to ${money(g.worth)} at the order rates, before tax.` : 'The full amount with tax.',
      check: (v) => (Number(v.invoice_amount) < 1 ? 'Enter the amount on the invoice.' : Number(v.invoice_amount) < paid && `${money(paid)} is already paid, so it cannot be less.`) },
  ]
  return <FormButton size={size} variant={variant} label={g.invoice_no ? 'Change invoice' : 'Add invoice'} title={g.invoice_no ? `Invoice from ${g.vendor.name}` : `Add the invoice from ${g.vendor.name}`} note={`For the delivery of ${full(g.received_on)}, ${g.number}, order ${g.po.number}.`} button="Save invoice" done="Invoice saved" fields={fields}
    initial={{ invoice_no: g.invoice_no, invoice_date: g.invoice_date ?? '', invoice_amount: g.invoice_amount ? String(g.invoice_amount) : '' }}
    aside={(v) => { const from = g.credit_from === 'grn' ? g.received_on : (v.invoice_date as string); return from && <p className="rounded-lg bg-secondary px-3 py-2 text-[13px]">To be paid by <b className="font-semibold">{full(dayPlus(from, g.credit_days!))}</b>, {plural(g.credit_days!, 'day')} after the {g.credit_from === 'grn' ? 'delivery' : 'invoice date'}.</p> }}
    onSubmit={(v) => send('POST', `grns/${g.id}/invoice/`, v)} />
}

const METHODS = [['bank', 'Bank transfer'], ['cheque', 'Cheque'], ['upi', 'UPI'], ['cash', 'Cash']] as const
/** Writes down one payment. The amount starts as all that is left, because that is what is paid most often. */
export const PaymentButton = ({ grn: g, size, variant }: Look) => {
  const left = g.outstanding!, fields: FieldSpec[] = [
    { name: 'amount', label: 'Amount paid now, ₹', type: 'money', check: (v) => (!(Number(v.amount) > 0) ? 'Enter the amount that was paid.' : Number(v.amount) > left && `Only ${money(left)} is left to pay.`) },
    { name: 'paid_on', label: 'Paid on', type: 'date', check: (v) => (v.paid_on as string) > today() && 'This date is in the future.' },
    { name: 'method', label: 'Paid by', type: 'choice', options: METHODS }, { name: 'reference', label: 'Cheque or transfer number', optional: true, hint: 'So the payment can be found later.' },
  ]
  return <FormButton size={size} variant={variant} label="Record payment" title={`Payment to ${g.vendor.name}`} note={`Invoice ${g.invoice_no}. ${money(left)} is left to pay${g.amount_paid ? ` of ${money(g.invoice_amount!)}` : ''}. This writes down a payment Accounts has made, it does not send money.`} button="Save payment" done="Payment recorded" fields={fields}
    initial={{ amount: String(left), paid_on: today() }} aside={(v) => { const rest = Math.round((left - Number(v.amount)) * 100) / 100; return Number(v.amount) > 0 && rest >= 0 && <p className="rounded-lg bg-secondary px-3 py-2 text-[13px]">{rest === 0 ? <b className="font-semibold">This pays the invoice in full.</b> : <><b className="font-semibold">{money(rest)}</b> will still be left to pay.</>}</p> }}
    onSubmit={(v) => send('POST', `grns/${g.id}/payments/`, v)} />
}

/** The one thing to do next with a bill, for a row of a list. */
export const BillAction = ({ grn: g }: { grn: Grn }) => (g.payment_status === 'awaited' ? <InvoiceButton grn={g} size="sm" /> : g.payment_status === 'paid' ? null : <PaymentButton grn={g} size="sm" />)

/** The bill of a delivery on its own page: what is left to pay, the invoice, and every payment so far. */
export function BillPart({ grn: g, nav }: { grn: Grn; nav: Nav }) {
  const { user } = useDesk(), edits = may(user, 'record_payments') && !g.cancelled, [state, tone] = billState(g), list = g.payments ?? []
  if (g.payment_status == null || (g.cancelled && !g.invoice_no)) return null
  if (!g.invoice_no) return <Part title="Invoice and payments" more={<Badge variant={tone}>{state}</Badge>}><p className="text-[13px] text-muted-foreground">Add the vendor's invoice when it comes. Then this shows what to pay and by when.</p>{edits && <div className="mt-3"><InvoiceButton grn={g} /></div>}</Part>
  return (
    <Part title="Invoice and payments" more={<Badge variant={tone}>{state}</Badge>}>
      <p className="text-3xl font-semibold tracking-tight tabular-nums">{money(g.outstanding!)}<span className="ms-1.5 text-sm font-normal tracking-normal text-muted-foreground">left to pay</span></p>
      <span className="mt-2 flex"><Bar done={g.amount_paid! / g.invoice_amount!} tone="bg-success" /></span>
      <p className="mt-1.5 text-xs text-muted-foreground">{money(g.amount_paid!)} paid of {money(g.invoice_amount!)}</p>
      {edits && <div className="mt-3 flex flex-wrap gap-2">{g.outstanding! > 0 && <PaymentButton grn={g} />}<InvoiceButton grn={g} variant={g.outstanding! > 0 ? 'ghost' : 'outline'} /></div>}
      <div className="-mx-4 mt-4 border-t [&>dl]:m-0"><Facts rows={[['Invoice', g.invoice_no], ['Invoice date', g.invoice_date && full(g.invoice_date)], ['Pay by', g.due_on && full(g.due_on)], ['Credit', `${plural(g.credit_days!, 'day')} from ${g.credit_from === 'grn' ? 'delivery' : 'invoice date'}`]]} /></div>
      <div className="-mx-4 flex items-center justify-between border-t bg-secondary/50 py-1 ps-4 pe-2"><h3 className="text-xs font-semibold">Payments</h3><Button size="sm" variant="ghost" onClick={() => nav.go(`paper:bill:${g.id}`)}><PrinterIcon />Print</Button></div>
      {list.length === 0 ? <p className="-mx-4 border-t px-4 pt-3 text-[13px] text-muted-foreground">Nothing is paid yet.</p> : <ul className="-mx-4 -mb-4">{list.map((p) => (
        <li key={p.id} className="border-t px-4 py-2 text-[13px]"><span className="flex items-center justify-between gap-2"><span className={cn('block font-medium tabular-nums', p.cancelled && 'text-muted-foreground line-through')}>{money(p.amount)}</span>
          {!p.cancelled && <span className="-me-2 -my-1 flex shrink-0"><Button size="sm" variant="ghost" title="Print the voucher of this payment" onClick={() => nav.go(`paper:payment:${p.id}`)}>Voucher</Button>{edits && <FormButton size="sm" variant="ghost" label="Remove" title={`Remove the payment of ${money(p.amount)}?`} note="For a payment that was entered wrongly. It stays in this list, crossed out, and the amount is left to pay again." fields={reason} danger button="Remove payment" done="Payment removed" onSubmit={(v) => send('POST', `payments/${p.id}/cancel/`, v)} />}</span>}</span>
          <span className="block text-xs break-words text-muted-foreground">{[p.paid_on && full(p.paid_on), p.method, p.reference].filter(Boolean).join(', ')}</span>{p.created_by && <span className="block text-xs text-muted-foreground">Entered by {p.created_by}</span>}{p.cancelled && <span className="block text-xs text-destructive">Removed. {p.cancel_reason}</span>}</li>
      ))}</ul>}
    </Part>
  )
}
