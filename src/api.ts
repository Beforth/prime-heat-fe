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

/** A file the server makes, with the name it gives it. */
export async function fetchFile(path: string, body?: unknown): Promise<{ name: string; blob: Blob }> {
  const response = await fetch(`/api/v1/${path}`, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrf() }, body: JSON.stringify(body) }).catch(() => { throw new ApiError('No connection to the server.', 503) })
  if (!response.ok) {
    if (response.status === 403) void queryClient.invalidateQueries({ queryKey: ['accounts/session/'] })
    throw new ApiError((await response.json().catch(() => null))?.message ?? 'The document could not be made. Try again.', response.status)
  }
  const said = response.headers.get('Content-Disposition') ?? '', coded = /filename\*=utf-8''([^;]+)/i.exec(said)?.[1]
  return { name: coded ? decodeURIComponent(coded) : (/filename="([^"]+)"/.exec(said)?.[1] ?? 'document.pdf'), blob: await response.blob() }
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

/** The names of the permissions, as in accounts/access.py. */
export type Right = 'view_requests' | 'make_requests' | 'view_orders' | 'make_orders' | 'approve_orders' | 'view_vendors' | 'edit_vendors' | 'view_prices' | 'view_payments' | 'record_payments'
  | 'view_stock' | 'edit_items' | 'view_inward' | 'make_inward' | 'view_outward' | 'make_outward' | 'view_counts' | 'make_counts' | 'approve_counts' | 'check_quality' | 'view_reports' | 'view_activity' | 'edit_projects' | 'edit_settings' | 'manage_users'
/** `may` is everything this person can do. `extra` is the part that is their own and not from a group. */
export interface User {
  id: number; username: string; name: string; first_name: string; last_name: string; email: string; is_active: boolean; is_admin: boolean
  title: string; groups: number[]; extra: Right[]; may: Right[]; last_login: string | null
}
/** Whether this person may do something. The server checks the same. */
export const may = (user: User, right: Right) => user.may.includes(right)
export interface Permission { key: Right; name: string; note: string; needs: Right[]; mine: boolean }
export interface PermissionSection { title: string; permissions: Permission[] }
export interface Group { id: number; name: string; may: Right[]; users: { id: number; name: string }[] }
export interface ItemRef { id: number; code: string; description: string; uom: string; buy_uom: string; buy_part: number; use_part: number }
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
  id: number; number: string; item: ItemRef; project: Project | null; quantity: number; from_stock: number; to_buy: number; to_order: number; waived: number
  required_by: string | null; remarks: string; status: 'cancelled' | 'to_buy' | 'covered'; warned: boolean; override_reason: string
  seen_available: number; seen_on_order: number; created_by: string; created_at: string
}
export interface Next { stage: number; text: string; need: Right | ''; link: string; label: string }
export interface IndentDetail extends Indent {
  next: Next | null
  orders: { id: number; number: string; quantity: number; fulfilled: number }[]
  reservations: { id: number; quantity: number; issued: number; released: number; remaining: number }[]
}
export interface Plan {
  available: number; on_order: number; from_stock: number; from_order: number; to_buy: number; to_order: number; warn: boolean; stock: Stock
  orders: { id: number; number: string; free: number; expected_on: string }[]
}
export interface Unit { id: number; code: string; name: string; decimals: number; active: boolean; items: number }
/** `quantity`, `received` and `due` are in the unit the item is used in. What starts with buy_ is what the vendor sees. */
export interface OrderLine {
  id: number; item: ItemRef; quantity: number; received: number; returned: number; due: number; rate: number | null; excess_reason: string
  buy_uom: string; buy_part: number; use_part: number; buy_quantity: number; planned: number; buy_received: number; buy_due: number; buy_rate: number | null; amount: number | null
}
export interface Order {
  id: number; number: string; vendor: { id: number; name: string }; status: 'awaiting' | 'open' | 'closed' | 'cancelled'; status_name: string
  expected_on: string; remarks: string; end_reason: string; due: number; total: number | null; created_by: string; created_at: string
  approved_by: string | null
  lines: OrderLine[]
}
export interface OrderDetail extends Order {
  next: Next | null
  before: Record<string, (Bought & { change: number | null }) | null>
  grns: { id: number; number: string; received_on: string; cancelled: boolean }[]
  indents: { id: number; number: string; project: string | null }[]
}
export interface GrnLine {
  id: number; item: ItemRef; quantity: number; buy_quantity: number; buy_uom: string; status: 'pending' | 'approved' | 'partial' | 'rejected'; status_name: string
  approved: number; rejected: number; returned: number; remarks: string; inspected_by: string | null; inspected_at: string | null
  files: { id: number; name: string }[]
}
export interface Grn {
  id: number; number: string; po: { id: number; number: string }; vendor: { id: number; name: string }; received_on: string
  challan_no: string; challan_date: string | null; invoice_no: string; invoice_date: string | null; cancelled: boolean; cancel_reason: string
  pending: number; created_by: string; created_at: string; lines: GrnLine[]; next?: Next | null
  invoice_amount?: number; amount_paid?: number; outstanding?: number; credit_days?: number; credit_from?: string
  due_on?: string | null; payment_status?: 'awaited' | 'unpaid' | 'partial' | 'paid'; worth?: number
  payments?: { id: number; amount: number; paid_on: string | null; method: string; reference: string; cancelled: boolean; cancel_reason: string; created_by: string | null }[]
}
export interface Bill { id: number; vendor: string; invoice_no: string; due_on: string | null; outstanding: number }
export interface Alert { kind: string; level: 'danger' | 'warning' | 'info'; title: string; note: string; link: string }
export interface Desk {
  today: string; company: string; alerts: Alert[]
  steps: { indent: number; approve: number; receive: number; late: number; inspect: number; low: number }; bills?: Bill[]; to_buy?: Indent[]
  deliveries?: { id: number; number: string; vendor: string; expected_on: string; items: string }[]
}
export interface Count {
  id: number; number: string; item: ItemRef; system: number; counted: number; difference: number; reason: string
  status: 'pending' | 'authorised' | 'refused'; status_name: string; counted_by: { id: number; name: string }; decided_by: string | null; created_at: string
}
export interface ReportInfo { key: string; title: string; note: string; group: string; filters: string[] }
/** `sums` holds the total of each column that may be added up, by the place of the column. */
export interface ReportGroup { value: string; label: string; note: string; count: number; sums: Record<string, number> }
export interface Report {
  title: string; total: number; count: number; page: number; size: number; columns: { label: string; type: 'text' | 'date' | 'qty' | 'money' }[]; groupable: string[]; sums: Record<string, number>
  /** What stands above the table: the answer in a few figures, and one chart. */
  figures?: { label: string; value: number | string; type: 'qty' | 'money' | 'date'; note: string; alert: boolean }[]
  chart?: { title: string; by: string; type: 'qty' | 'money'; bars: { label: string; value: number }[]; rest: { count: number; value: number } | null } | null
  group: string; groups: ReportGroup[]; rows: (string | number | null)[][]; links: { row: string | null; cells: Record<string, string> }[]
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
  quantity: number; buy_quantity: number; buy_uom: string; approved: number; rejected: number; returned: number; challan_no: string; invoice_no: string
  status: GrnLine['status'] | 'cancelled'; status_name: string; entered_by: string
}
export interface Movement {
  id: number; at: string; kind: string; kind_name: string; reference: string; grn: number | null; item: ItemRef; project: Project | null
  usable: number; pending: number; rejected: number; value: number | null; remarks: string; user: string
}
export interface Done { id: number; at: string; user: string; action: string; detail: string }
/** What the home page shows. A part that is missing is not for this person. */
export interface Dashboard {
  today: string; hour: number; requests?: { to_buy: number; soon: number }; orders?: { coming: number; late: number; week: number; awaiting: number; month?: number; last_month?: number }
  vendors?: { id: number; name: string; value: number; orders: number }[]; payments?: { all: number; late: number; late_n: number; week: number; week_n: number; missing: number }
  quality?: { waiting: number; days: number; approved: number; partial: number; rejected: number }; inward?: { today: number; month: number; to_return: number }; outward?: { today: number; month: number }
  ready?: { id: number; code: string; name: string; materials: string[] }[]; stock?: { items: number; low: number; value?: number; reserved?: number; idle?: number; idle_items?: number }
  low?: { id: number; code: string; description: string; uom: string; available: number; min_level: number; on_order: number }[]; months?: { month: string; bought: number; used: number }[]
  latest: { everyone: boolean; rows: { id: number; at: string; user: string; action: string; detail: string; about: string[] }[] }
}
