import * as React from 'react'
import { createPortal } from 'react-dom'

import { queryClient, type Project, type Vendor } from './api'
import { Button } from './components/ui/button'
import { PrinterIcon } from './components/ui/icons'
import { toast } from './components/ui/toast'
import type { Col, Views } from './listing'
import { formatDay, money, sum } from './parts'

// Prints any list. The cells are drawn once out of sight and read as words, so the paper has the same columns and wording as the screen.

/** True while a list is drawn for paper. What the screen shortens is then written out. */
// oxlint-disable-next-line react/only-export-components
export const Printing = React.createContext(false)
/** The free place at the right of a Part's title, where a list inside the Part puts its Print button. */
// oxlint-disable-next-line react/only-export-components
export const TitleEnd = React.createContext<HTMLElement | null>(null)

/** As many rows as a paper takes, as in report_table.py. */
const MOST = 2000
interface ListPaper { title: string; facts: [string, string][]; columns: { label: string; end: boolean }[]; rows: string[][]; total: number; sums?: string[] }
let waiting: ListPaper | undefined
/** The list that Print was pressed on last. It is gone after the page is loaded again. */
// oxlint-disable-next-line react/only-export-components
export const listPaper = () => waiting

/** The words of a cell, with a line for each block in it. */
function words(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? ''
  if (!(node instanceof Element) || node.matches('button[aria-label], input, [aria-hidden=true]')) return ''
  if (node.matches('svg')) return node.getAttribute('aria-label') ? `${node.getAttribute('aria-label')} ` : ''
  const inner = [...node.childNodes].map(words).join('')
  return node.matches('.block, .grid, .flex-col, p, li, div') || node.parentElement?.matches('.grid, .flex-col') ? `\n${inner}\n` : inner
}
const tidy = (text: string) => { const lines = text.split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean); return lines.length === 1 && lines[0] === '-' ? '' : lines.join('\n').slice(0, 2000) }

const full = (d: string) => formatDay(d, { day: 'numeric', month: 'short', year: 'numeric' })
/** What the list was narrowed by, in words for the top of the paper. */
function narrowing(f: Record<string, string>, search: string, views?: Views): [string, string][] {
  const name = (path: string, id: string) => { const x = queryClient.getQueryData<(Vendor | Project)[]>([path])?.find((r) => String(r.id) === id); return x ? ('code' in x ? x.code : x.name) : '' }
  const view = views && views.options.find(([v]) => v === f[views.name])
  return ([['Showing', view?.[1] ?? ''], ['From', f.start ? full(f.start) : ''], ['To', f.end ? full(f.end) : ''], ['Vendor', f.vendor ? name('vendors/', f.vendor) : ''], ['Project', f.project ? name('projects/', f.project) : ''], ['Search', search]] as [string, string][]).filter(([, v]) => v)
}

export function PrintList<T extends { id: number }>({ cols, load, f, search, views, boxed }: { cols: Col<T>[]; load: (most: number) => Promise<{ rows: T[]; total: number }>; f: Record<string, string>; search: string; views?: Views; boxed: boolean }) {
  const [got, setGot] = React.useState<{ rows: T[]; total: number }>(), [busy, setBusy] = React.useState(false), hidden = React.useRef<HTMLDivElement>(null), button = React.useRef<HTMLButtonElement>(null), slot = React.useContext(TitleEnd)
  const start = async () => { setBusy(true); try { setGot(await load(MOST)) } catch (e) { toast.error((e as Error).message); setBusy(false) } }
  /** Only of a paper with every row on it. Half a total would be read as the whole one. */
  const sums = (all: T[]) => { const first = cols.findIndex((c) => c.total); return first > 0 ? cols.map((c, i) => (c.total ? money(sum(all.map(c.total))) : i === 0 ? 'Total' : '')) : undefined }
  const finish = React.useEffectEvent(() => {
    const page = document.querySelector('main h1')?.textContent ?? '', part = boxed ? button.current?.closest('section[aria-label]')?.getAttribute('aria-label') : undefined, record = document.querySelector('[aria-label=Breadcrumb] [aria-current=page]')?.textContent ?? ''
    waiting = { title: part ?? page, facts: [...(part ? [['For', record && !page.includes(record) ? `${page}, ${record}` : page] as [string, string]] : []), ...narrowing(f, search, views)], total: got!.total, sums: got!.rows.length === got!.total ? sums(got!.rows) : undefined,
      columns: cols.map((c) => ({ label: c.head, end: !!c.end })), rows: [...hidden.current!.children].map((row) => [...row.children].map((cell) => tidy(words(cell)))) }
    location.hash = `paper:list:${location.hash.slice(1).split(':')[0] || 'home'}`
  })
  React.useEffect(() => { if (got) finish() }, [got])
  const print = <Button ref={button} type="button" data-print variant="ghost" size={boxed ? 'sm' : undefined} loading={busy} title="Print this list (Ctrl P)" aria-label="Print this list" onClick={() => void start()} className={boxed ? '-my-1' : undefined}>{!busy && <PrinterIcon />}<span className={boxed ? undefined : 'hidden @4xl/page:inline'}>Print</span></Button>
  return <>{boxed ? slot && createPortal(print, slot) : print}{got && <div hidden ref={hidden}><Printing value={true}>{got.rows.map((r) => <div key={r.id}>{cols.map((c) => <div key={c.head}>{c.cell(r)}</div>)}</div>)}</Printing></div>}</>
}
