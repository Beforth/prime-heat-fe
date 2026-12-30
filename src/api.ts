import { QueryClient, useQuery } from '@tanstack/react-query'

export class ApiError extends Error {
  status: number
  /** What the server says about single fields. */
  fields: Record<string, string>
  constructor(message: string, status: number, errors?: unknown) {
    super(message)
    this.status = status
    this.fields = Object.fromEntries(Object.entries(errors ?? {}).flatMap(([name, said]) => (Array.isArray(said) && typeof said[0] === 'string' ? [[name, said[0]]] : [])))
  }
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Several people work on the same stock, so open pages refresh by themselves.
      refetchInterval: 30_000,
      retry: (n, error) => n < 2 && !(error instanceof ApiError && error.status < 500),
    },
  },
})

const csrf = () => /(?:^|; )csrftoken=([^;]+)/.exec(document.cookie)?.[1] ?? ''

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData
  let response: Response
  try {
    response = await fetch(`/api/v1/${path}`, {
      method,
      headers: { Accept: 'application/json', 'X-CSRFToken': csrf(), ...(form || body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: form ? body : body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('No connection to the server. Nothing was saved.', 503)
  }
  const reply = await response.json().catch(() => null)
  if (!response.ok || !reply?.success) {
    // The session ended or the account was disabled: show the sign-in page.
    if (response.status === 403 && path !== 'accounts/session/') void queryClient.invalidateQueries({ queryKey: ['accounts/session/'] })
    throw new ApiError(reply?.message ?? 'Something went wrong on the server. Try again.', response.status, reply?.errors)
  }
  return reply.data as T
}

export const useApi = <T,>(path: string, enabled = true) =>
  useQuery({ queryKey: [path], queryFn: () => call<T>('GET', path), enabled })

/** Every write can change stock seen on any open page, so all of them load again. After a refusal too: someone else may have moved the stock first. */
export async function send<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  try {
    return await call<T>(method, path, body)
  } finally {
    await queryClient.invalidateQueries()
  }
}

export type Role = 'purchase' | 'store' | 'quality' | 'management' | 'admin'
export interface User {
  id: number; username: string; name: string; first_name: string; last_name: string; email: string
  role: Role; role_name: string; can_approve_po: boolean; can_authorise_adjustment: boolean; is_active: boolean
}
/** Whether this person does the work of a role. The super admin does all of it. The server checks the same. */
export const can = (user: User, role: Role) => user.role === role || user.role === 'admin'
export interface ItemRef { id: number; code: string; description: string; uom: string }
export interface Stock { usable: number; reserved: number; available: number; on_order: number; pending: number; rejected: number }
export interface Item extends ItemRef, Stock {
  specification: string; min_level: number; max_level: number; unidentified: boolean; active: boolean; average_cost: number | null
}
export interface Project { id: number; code: string; name: string; active: boolean }
export interface Vendor {
  id: number; name: string; active: boolean; contact?: string; phone?: string; email?: string; gstin?: string
  credit_days?: number; credit_from?: string
}
export interface ItemDetail extends Item {
  reservations: { id: number; project: Project; indent: { id: number; number: string }; remaining: number }[]
  incoming: { po: { id: number; number: string }; vendor: string; due: number; expected_on: string; status: string }[]
}
export interface Indent {
  id: number; number: string; item: ItemRef; project: Project | null; quantity: number; from_stock: number; to_buy: number
  required_by: string | null; remarks: string; status: 'cancelled' | 'to_buy' | 'covered'; warned: boolean; override_reason: string
  seen_available: number; seen_on_order: number; created_by: string; created_at: string
}
export interface Next { stage: number; text: string; role: Role | ''; link: string; label: string }
export interface IndentDetail extends Indent {
  next: Next | null
  orders: { id: number; number: string; quantity: number; fulfilled: number }[]
  reservations: { id: number; quantity: number; issued: number; released: number; remaining: number }[]
}
export interface Plan {
  available: number; on_order: number; from_stock: number; from_order: number; to_buy: number; warn: boolean; stock: Stock
  orders: { id: number; number: string; free: number; expected_on: string }[]
}
export interface Order {
  id: number; number: string; vendor: { id: number; name: string }; status: 'awaiting' | 'open' | 'closed' | 'cancelled'; status_name: string
  expected_on: string; remarks: string; end_reason: string; due: number; total: number | null; created_by: string; created_at: string
  approved_by: string | null
  lines: { id: number; item: ItemRef; quantity: number; received: number; returned: number; due: number; rate: number | null; excess_reason: string }[]
}
export interface OrderDetail extends Order {
  next: Next | null
  before: Record<string, (Bought & { change: number | null }) | null>
  grns: { id: number; number: string; received_on: string; cancelled: boolean }[]
  indents: { id: number; number: string; project: string | null }[]
}
export interface GrnLine {
  id: number; item: ItemRef; quantity: number; status: 'pending' | 'approved' | 'partial' | 'rejected'; status_name: string
  approved: number; rejected: number; returned: number; remarks: string; inspected_by: string | null; inspected_at: string | null
  files: { id: number; name: string }[]
}
export interface Grn {
  id: number; number: string; po: { id: number; number: string }; vendor: { id: number; name: string }; received_on: string
  challan_no: string; challan_date: string | null; invoice_no: string; invoice_date: string | null; cancelled: boolean; cancel_reason: string
  pending: number; created_by: string; created_at: string; lines: GrnLine[]; next?: Next | null
  invoice_amount?: number; amount_paid?: number; outstanding?: number; credit_days?: number; credit_from?: string
  due_on?: string | null; payment_status?: 'awaited' | 'unpaid' | 'partial' | 'paid'
}
export interface Bill { id: number; vendor: string; invoice_no: string; due_on: string | null; outstanding: number }
export interface Alert { kind: string; level: 'danger' | 'warning' | 'info'; title: string; note: string; link: string }
export interface Desk {
  today: string; company: string; letterhead: { address: string; gstin: string; terms: string }; alerts: Alert[]
  steps: { indent: number; approve: number; receive: number; late: number; inspect: number; low: number }; bills?: Bill[]; to_buy?: Indent[]
  deliveries?: { id: number; number: string; vendor: string; expected_on: string; items: string }[]
  totals?: {
    value: number; reserved_value: number; items: number; idle_items: number; idle_value: number; overrides: number
    months: { month: string; bought: number; used: number }[]
  }
}
export interface Count {
  id: number; number: string; item: ItemRef; system: number; counted: number; difference: number; reason: string
  status: 'pending' | 'authorised' | 'refused'; status_name: string; counted_by: { id: number; name: string }; decided_by: string | null; created_at: string
}
export interface ReportInfo { key: string; title: string; note: string; group: string; filters: string[] }
export type ReportRow = (string | number | null)[]
/** `sums` holds the total of each column that may be added up, by the place of the column. */
export interface ReportGroup { value: string; label: string; note: string; count: number; sums: Record<string, number>; rows: ReportRow[] }
export interface Report {
  title: string; total: number; count: number; page: number; size: number; columns: { label: string; type: 'text' | 'date' | 'qty' | 'money' }[]; groupable: string[]; sums: Record<string, number>
  group: string; groups: ReportGroup[]; rows: ReportRow[]; links: { row: string | null; cells: Record<string, string> }[]
}
export interface Paged<T> { rows: T[]; total: number; page: number; size: number; to_pay?: number; counts?: Record<string, number> }
export interface Bought { rate: number; on: string; vendor: { id: number; name: string }; po: { id: number; number: string } }
export interface VendorRate { id: number; name: string; times: number; quantity: number; last: number; last_on: string; lowest: number; average: number; dearer: number }
export interface ItemRate {
  id: number; item: ItemRef; times: number; last: Bought | null; change: number | null; lowest: number | null; highest: number | null; average: number | null
  vendors: VendorRate[]; opening: { rate: number; on: string } | null
}
export interface Purchase extends Bought { id: number; quantity: number; amount: number; change: number | null }
export interface ItemRates extends ItemRate { history: Purchase[] }
export interface VendorItem { id: number; item: ItemRef; times: number; quantity: number; last: Bought; change: number | null; lowest: number; average: number; cheaper: VendorRate | null }
export interface VendorDetail extends Vendor { items: VendorItem[]; bought: number; orders: number; to_pay: number }
export interface InwardRow {
  id: number; grn: { id: number; number: string }; po: { id: number; number: string }; received_on: string; vendor: string; item: ItemRef
  quantity: number; approved: number; rejected: number; returned: number; challan_no: string; invoice_no: string
  status: GrnLine['status'] | 'cancelled'; status_name: string; entered_by: string
}
export interface Movement {
  id: number; at: string; kind: string; kind_name: string; reference: string; grn: number | null; item: ItemRef; project: Project | null
  usable: number; pending: number; rejected: number; value: number | null; remarks: string; user: string
}
export interface Done { id: number; at: string; user: string; action: string; detail: string }
