import * as React from 'react'

import { ApiError, call, may, queryClient, send, useApi, type Desk, type Right, type User } from './api'
import { Avatar } from './components/ui/avatar'
import { Breadcrumb } from './components/ui/breadcrumb'
import { Button } from './components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, Sheet, SheetContent, SheetTitle } from './components/ui/dialog'
import { ArrowLeftIcon, BarChartIcon, BoxIcon, ClipboardCheckIcon, ClipboardListIcon, FolderIcon, HelpCircleIcon, HomeIcon, ListChecksIcon, MenuIcon, ReceiptIcon, ScaleIcon, SendIcon, SettingsIcon, ShieldCheckIcon, ShoppingBagIcon, StoreIcon, TagIcon, TruckIcon, UsersIcon } from './components/ui/icons'
import { Input } from './components/ui/input'
import { Field } from './components/ui/label'
import { ShortcutsDialog } from './components/ui/shortcuts-dialog'
import { ThemeToggle } from './components/ui/theme-toggle'
import { toast } from './components/ui/toast'
import { NewIndent, NewOrder, Outward, Receive, StoreForm } from './forms'
import { Logo, Menu, QuickNew, Bell, KEYS, Search, Sidebar, leaves, useKeys, useKept, type Entry, type Recent } from './frame'
import { allSaved, leave, stay, useAddress, useLeaving } from './guard'
import { cn } from './lib/utils'
import { forgetLists } from './listing'
import { Bills, Counts, Expected, Help, Indents, InwardList, Items, Orders, OutwardList, Projects, Quality, Vendors } from './lists'
import { AskLeave, DeskContext, Page, SmartForm, Tabs, Tick, type Crumb, type DeskState, type Nav } from './parts'
import { Paper } from './papers'
import { GrnPage, IndentPage, ItemPage, OrderPage } from './records'
import { Rates, VendorPage } from './rates'
import { Home } from './home'
import { ReportPage, Reports } from './reports'
import { Settings } from './settings'
import { Units } from './units'
import { GroupPage, Groups, UserPage, Users } from './users'

export default function App() {
  const session = useApi<User | null>('accounts/session/'), [was, setWas] = React.useState<User>()
  if (session.data && session.data !== was) setWas(session.data)
  if (session.isPending) return null
  if (session.isError) return <Page title="The server is not answering" facts={session.error.message} act={<Button onClick={() => void session.refetch()}>Try again</Button>} />
  // When the session ends while someone works, the sign-in covers the page. What they typed is still there afterwards.
  const user = session.data ?? was
  return <>{user && <div className="contents" inert={!session.data}><Workspace key={user.id} user={user} /></div>}{!session.data && <SignIn again={was} />}</>
}

function SignIn({ again }: { again?: User }) {
  const [username, setUsername] = React.useState(again?.username ?? ''), [password, setPassword] = React.useState(''), [error, setError] = React.useState(''), [busy, setBusy] = React.useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('')
    try { 
      const user = await call<User>('POST', 'accounts/login/', { username, password })
      if (user.id === again?.id) { queryClient.setQueryData(['accounts/session/'], user); return void queryClient.invalidateQueries() }
      allSaved(); queryClient.clear(); queryClient.setQueryData(['accounts/session/'], user); location.reload()
    }
    catch (problem) { setError(problem instanceof ApiError && problem.status === 429 ? 'Too many tries. Wait a minute.' : (problem as Error).message); setBusy(false) }
  }
  return (
    <main className={cn('grid min-h-dvh place-items-center bg-ground p-4 text-foreground', again && 'fixed inset-0 z-[100] overflow-y-auto')}>
      <form onSubmit={submit} className="grid w-full max-w-sm gap-5 rounded-lg border bg-card p-8 shadow-(--elev-1)"><Logo className="h-16 justify-self-start" /><h1 className="text-2xl font-semibold tracking-tight">Sign in{again && ' again'}</h1>
        {again && <p className="-mt-3 text-[13px] text-muted-foreground">You were signed out. What you were typing is still there after you sign in.</p>}
        <Field label="Username"><Input autoFocus={!again} autoComplete="username" autoCapitalize="none" value={username} onChange={(e) => setUsername(e.target.value)} /></Field><Field label="Password"><Input type="password" autoFocus={!!again} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}<Button type="submit" loading={busy} disabled={!username || !password}>Sign in</Button><p className="text-xs text-muted-foreground">Forgot it? The administrator can set a new password.</p></form>
    </main>
  )
}

type Draw = (nav: Nav, a: string, b: string) => React.ReactNode
/** Every page: the permissions that open it, any one of them is enough, and what it shows. No permission means everybody. The address is #page or #page:id. */
const PAGES: Record<string, { needs: Right[]; draw: Draw }> = {
  home: { needs: [], draw: (nav) => <Home nav={nav} /> }, help: { needs: [], draw: () => <Help /> },
  items: { needs: ['view_stock'], draw: () => <Items /> }, item: { needs: ['view_stock'], draw: (nav, a, b) => <ItemPage key={a} id={+a} nav={nav} jump={b === 'rates'} /> },
  counts: { needs: ['view_counts'], draw: (nav) => <Counts nav={nav} /> },
  indents: { needs: ['view_requests'], draw: (nav) => <Indents nav={nav} /> }, indent: { needs: ['view_requests'], draw: (nav, a) => <IndentPage key={a} id={+a} nav={nav} /> },
  orders: { needs: ['view_orders'], draw: (nav) => <Orders nav={nav} /> }, order: { needs: ['view_orders', 'view_inward'], draw: (nav, a) => <OrderPage key={a} id={+a} nav={nav} /> },
  quality: { needs: ['check_quality'], draw: (nav) => <Quality nav={nav} /> }, inward: { needs: ['view_inward'], draw: (nav) => <InwardList nav={nav} /> }, outward: { needs: ['view_outward'], draw: (nav) => <OutwardList nav={nav} /> }, grn: { needs: ['view_inward'], draw: (nav, a) => <GrnPage key={a} id={+a} nav={nav} /> },
  paper: { needs: [], draw: (_, a, b) => <Paper key={`${a}${b}`} kind={a} id={b} /> }, receive: { needs: ['make_inward'], draw: (_, a) => <Receive key={a} id={+a} /> },
  bills: { needs: ['view_payments'], draw: () => <Bills /> }, vendors: { needs: ['view_vendors'], draw: () => <Vendors /> }, vendor: { needs: ['view_vendors'], draw: (nav, a) => <VendorPage key={a} id={+a} nav={nav} /> }, rates: { needs: ['view_prices'], draw: () => <Rates /> },
  reports: { needs: ['view_reports'], draw: (nav) => <Reports nav={nav} /> }, report: { needs: ['view_reports'], draw: (nav, a) => <ReportPage key={a} id={a} nav={nav} /> },
  units: { needs: ['edit_items'], draw: () => <Units /> }, settings: { needs: ['edit_settings'], draw: () => <Settings /> }, projects: { needs: ['edit_projects'], draw: () => <Projects /> }, users: { needs: ['manage_users'], draw: (nav) => <Users nav={nav} /> }, groups: { needs: ['manage_users'], draw: (nav) => <Groups nav={nav} /> },
  user: { needs: ['manage_users'], draw: (_, a) => <UserPage key={a} id={+a} /> }, 'new:user': { needs: ['manage_users'], draw: () => <UserPage key="new" /> },
  group: { needs: ['manage_users'], draw: (nav, a) => <GroupPage key={a} id={+a} nav={nav} /> }, 'new:group': { needs: ['manage_users'], draw: (nav) => <GroupPage key="new" nav={nav} /> },
  'new:indent': { needs: ['make_requests'], draw: (_, a) => <NewIndent key={a} item={a} /> }, 'new:order': { needs: ['make_orders'], draw: (nav, a) => <NewOrder key={a} pick={a} nav={nav} /> },
  'new:inward': { needs: ['make_inward'], draw: (nav) => <Expected nav={nav} /> }, 'new:issue': { needs: ['make_outward'], draw: (_, a, b) => <Outward key={`issue${a}${b}`} item={a} project={b} /> },
  'new:return': { needs: ['make_outward'], draw: () => <StoreForm key="return" kind="return" /> }, 'new:count': { needs: ['make_counts'], draw: () => <StoreForm key="count" kind="count" /> },
}
const MENU: Entry[] = [
  { id: 'home', label: 'Home', icon: <HomeIcon /> },
  { label: 'Purchase', items: [
    { id: 'indents', label: 'Requests', icon: <ClipboardListIcon />, also: ['indent', 'new:indent'], count: (d) => d.steps.indent },
    { id: 'orders', label: 'Orders', icon: <ShoppingBagIcon />, also: ['order', 'new:order'] },
    { id: 'rates', label: 'Rates', icon: <TagIcon /> },
    { id: 'vendors', label: 'Vendors', icon: <StoreIcon />, also: ['vendor'] },
    { id: 'bills', label: 'Vendor payments', icon: <ReceiptIcon /> },
  ] },
  { label: 'Store', items: [
    { id: 'items', label: 'Stock', icon: <BoxIcon />, also: ['item'] },
    { id: 'inward', label: 'Inward', icon: <TruckIcon />, views: [['inward', 'Inward list'], ['new:inward', 'Expected deliveries']], also: ['receive', 'grn'], count: (d) => d.steps.receive },
    { id: 'outward', label: 'Outward', icon: <SendIcon />, also: ['new:issue', 'new:return'] },
    { id: 'counts', label: 'Stock counts', icon: <ListChecksIcon />, also: ['new:count'] },
  ] },
  { id: 'quality', label: 'Quality check', icon: <ClipboardCheckIcon />, count: (d) => d.steps.inspect },
  { id: 'reports', label: 'Reports', icon: <BarChartIcon />, also: ['report'] },
  { label: 'Settings', items: [{ id: 'projects', label: 'Projects', icon: <FolderIcon /> }, { id: 'units', label: 'Units', icon: <ScaleIcon /> }, { id: 'users', label: 'Users', icon: <UsersIcon />, also: ['user', 'new:user'] }, { id: 'groups', label: 'Permission groups', icon: <ShieldCheckIcon />, also: ['group', 'new:group'] }, { id: 'settings', label: 'Company settings', icon: <SettingsIcon /> }] },
]
const split = (id: string): [string, string, string] => { const [x = '', y = '', a = '', b = ''] = id.split(':'); return x === 'new' ? [`new:${y}`, a, b] : [x, y, a] }

function Workspace({ user }: { user: User }) {
  const at = useAddress(), leaving = useLeaving(), [adding, setAdding] = React.useState(false)
  const desk = useApi<Desk>('desk/').data, [drawer, setDrawer] = React.useState(false), sheet = React.useRef<HTMLElement>(null)
  const [rail, setRail] = useKept('menu-small', false), [hints, setHints] = useKept('page-hints', true), [recent, setRecent] = useKept<Recent[]>(`recent-${user.id}`, []), [crumb, setCrumb] = React.useState<Crumb>()
  const allowed = (key: string) => key in PAGES && (!PAGES[key]!.needs.length || PAGES[key]!.needs.some((x) => may(user, x)))
  const [asked, a, b] = split(at), key = allowed(asked) ? asked : 'home'
  const nav = React.useMemo<Nav>(() => ({ go: (id) => { location.hash = id } }), [])
  const visit = React.useEffectEvent((page: Crumb) => { const [name, id] = at.split(':'); setRecent([{ ...page, at: `${name}:${id}` }, ...recent.filter((r) => r.at !== `${name}:${id}`)].slice(0, 8)) })
  const [record, setRecord] = React.useState<Crumb>()
  React.useEffect(() => { if (record) visit(record) }, [record])
  const state = React.useMemo<DeskState>(() => ({ user, hints, finish: (to) => { allSaved(); forgetLists(); location.replace(`#${to}`) }, open: (page, isRecord) => { setCrumb(page); setRecord(isRecord ? page : undefined) } }), [user, hints])
  const menu = MENU.map((e) => ('items' in e ? { ...e, items: e.items.filter((m) => allowed(m.id)) } : e)).filter((e) => ('items' in e ? e.items.length : allowed(e.id)))
  const all = leaves(menu), belongs = key !== 'paper' ? key : a === 'list' ? b : ({ return: 'grn', bill: 'grn', payment: 'grn', slip: 'new:issue' } as Record<string, string>)[a] ?? a, here = key === 'help' ? undefined : all.find((m) => m.id === key || m.views?.some(([id]) => id === key)) ?? all.find((m) => m.id === belongs || m.also?.includes(belongs)), views = here?.views?.filter(([id]) => allowed(id)), view = views?.find(([id]) => id === key)
  const top = here?.id === key || !!view, group = menu.find((e) => 'items' in e && e.items.includes(here!))
  React.useEffect(() => { sheet.current?.scrollTo(0, 0); setDrawer(false) }, [at])
  const title = top ? (view && view[0] !== here!.id ? view[1] : here!.label) : crumb?.label ?? here?.label ?? 'Help'
  React.useEffect(() => { document.title = `${title} · ${desk?.company ?? 'Inventory'}` }, [title, desk?.company])
  const back = () => (history.length > 1 ? history.back() : nav.go('home'))
  useKeys({ back: top ? undefined : back, onNew: () => setAdding(true) })
  const path = [...(group ? [{ label: group.label }] : []), ...(here ? [{ label: here.label, href: `#${here.id}` }] : []), ...(title !== here?.label ? [{ label: title }] : [])]

  return (
    <DeskContext value={state}>
      <div className="flex h-dvh overflow-hidden bg-ground text-foreground">
        <Sidebar menu={menu} here={here} desk={desk} rail={rail} onRail={setRail} />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-13 shrink-0 items-center gap-1.5 border-b px-3 lg:mx-6 lg:px-0">
            <Button variant="ghost" size="icon" aria-label="Menu" className="lg:hidden" onClick={() => setDrawer(true)}><MenuIcon /></Button>
            {rail && <Logo className="me-3 hidden h-8 lg:block" />}
            {!top && <Button variant="outline" aria-label="Back" className="me-2" title="Esc" onClick={back}><ArrowLeftIcon /><span className="hidden sm:inline">Back</span></Button>}
            <Breadcrumb items={path} className="me-auto hidden min-w-0 whitespace-nowrap md:flex [&>:last-child]:truncate" /><span className="flex-1 md:hidden" />
            <Search menu={menu} allowed={allowed} nav={nav} recent={recent} /><QuickNew allowed={allowed} nav={nav} open={adding} onOpen={setAdding} />
            <Bell alerts={desk?.alerts ?? []} nav={nav} /><Button variant="ghost" size="icon" asChild><a href="#help" aria-label="Help" title="Help"><HelpCircleIcon /></a></Button><ThemeToggle className="size-(--control-h) rounded-md" /><Account user={user} hints={hints} onHints={setHints} />
          </header>
          <main ref={sheet} tabIndex={0} className="@container/page relative flex min-h-0 flex-1 flex-col overflow-y-auto outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
            <Tabs value={view && views!.length > 1 ? <nav aria-label={here!.label} className="flex flex-wrap gap-1">{views!.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={id === key ? 'page' : undefined} className={cn('rounded-md px-3 py-1 text-base font-semibold tracking-tight outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', id === key ? 'bg-card text-accent-foreground shadow-(--elev-1)' : 'text-muted-foreground hover:bg-foreground/6')}>{label}</a>)}</nav> : null}>
              {PAGES[key]!.draw(nav, a, b)}
            </Tabs>
          </main>
        </div>
        <Sheet open={drawer} onOpenChange={setDrawer}><SheetContent side="left" aria-describedby={undefined} className="w-72 overflow-y-auto bg-card p-3"><SheetTitle className="px-2 py-2"><Logo /></SheetTitle><Menu menu={menu} here={here} desk={desk} /></SheetContent></Sheet>
        <AskLeave open={!!leaving} onStay={stay} onLeave={leave} /><ShortcutsDialog groups={KEYS} />
      </div>
    </DeskContext>
  )
}

function Account({ user, hints, onHints }: { user: User; hints: boolean; onHints: (on: boolean) => void }) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <button type="button" aria-label={`${user.name}, account`} onClick={() => setOpen(true)} className="ms-1 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"><Avatar name={user.name} size="sm" /></button>
      <Dialog open={open} onOpenChange={setOpen}><DialogContent>
        <DialogTitle>{user.name}</DialogTitle><DialogDescription>{user.username}, {user.title}</DialogDescription>
        <Tick checked={hints} onChange={onHints}>Explain each page in a line under its title</Tick>
        <SmartForm button="Change password" fields={[{ name: 'current', label: 'Current password', type: 'password' }, { name: 'new', label: 'New password', type: 'password', hint: 'At least 8 characters.' }]} onSubmit={async (v) => { await send('POST', 'accounts/password/', v); setOpen(false); toast.success('Password changed') }} />
        <Button variant="outline" onClick={async () => { await call('POST', 'accounts/logout/').catch(() => {}); location.reload() }}>Sign out</Button>
      </DialogContent></Dialog>
    </>
  )
}
