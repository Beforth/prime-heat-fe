import { useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { call, may, send, useApi, type Group, type Permission, type PermissionSection, type Right, type User } from './api'
import { Avatar } from './components/ui/avatar'
import { Badge } from './components/ui/badge'
import { Button } from './components/ui/button'
import { Dialog, DialogContent, DialogTitle } from './components/ui/dialog'
import { plural } from './components/ui/format'
import { PlusIcon, ShieldCheckIcon } from './components/ui/icons'
import { Input } from './components/ui/input'
import { Field } from './components/ui/label'
import { toast } from './components/ui/toast'
import { cn } from './lib/utils'
import { Dash, Listing, Pair, type Col } from './listing'
import { Columns, Form, Load, Note, Page, PageBar, Part, SaveBar, Tick, link, useDesk, useSave, when, FormButton, type Nav } from './parts'

// Who may sign in, and what each person may do. Permissions come from groups, or are given to one person.

const useGroups = () => useApi<Group[]>('accounts/groups/')
/** Permission names never change while the app runs, so they are read once. */
const useSections = () => useQuery({ queryKey: ['accounts/permissions/'], queryFn: () => call<PermissionSection[]>('GET', 'accounts/permissions/'), refetchInterval: false, staleTime: 300_000 })

// ---------------------------------------------------------------- lists

const USER_COLS = (groups: Group[], all: number): Col<User>[] => [
  { head: 'Name', value: (u) => u.name, cell: (u) => <span className="flex items-center gap-2.5 font-medium"><Avatar name={u.name} size="xs" />{u.name}</span> }, { head: 'Username', value: (u) => u.username, cell: (u) => u.username }, { head: 'Email', cell: (u) => u.email || <Dash /> },
  { head: 'Groups', value: (u) => u.title, cell: (u) => (u.is_admin ? <Badge variant="info">Super admin</Badge> : u.groups.length ? <span className="flex flex-wrap gap-1">{u.groups.map((g) => <Badge key={g}>{groups.find((x) => x.id === g)?.name}</Badge>)}</span> : <Dash />) },
  { head: 'Own permissions', value: (u) => u.extra.length, end: true, cell: (u) => u.extra.length || <Dash /> }, { head: 'Can do', value: (u) => u.may.length, end: true, cell: (u) => `${u.may.length} of ${all}` },
  { head: 'Last signed in', value: (u) => u.last_login ?? '', cell: (u) => (u.last_login ? when(u.last_login) : <span className="text-muted-foreground">Never</span>) }, { head: 'Status', value: (u) => String(u.is_active), cell: (u) => <Badge variant={u.is_active ? 'success' : 'default'}>{u.is_active ? 'Can sign in' : 'Disabled'}</Badge> },
]
const userKeep = (u: User, f: Record<string, string>) => (f.view === 'off' ? !u.is_active : f.view === 'admin' ? u.is_admin : f.view === 'none' ? !u.may.length : f.view?.startsWith('g') ? u.groups.includes(Number(f.view.slice(1))) : true)
export function Users({ nav }: { nav: Nav }) {
  const groups = useGroups().data ?? [], all = useSections().data?.reduce((a, s) => a + s.permissions.length, 0) ?? 0, cols = React.useMemo(() => USER_COLS(groups, all), [groups, all])
  return <Load query={useApi<User[]>('accounts/users/')}>{(users) => (
    <Page fill title="Users" note="Each person has their own sign-in, so every entry shows who made it. Their groups say what they may do." act={<><Button variant="outline" onClick={() => nav.go('new:group')}><PlusIcon />New permission group</Button><Button onClick={() => nav.go('new:user')}><PlusIcon />New user</Button></>}>
      <Listing id="users" rows={users} cols={cols} find="Name, username or group" look={(u) => `${u.name} ${u.username} ${u.title} ${u.email}`} keep={userKeep} open={(u) => `user:${u.id}`} empty="No users yet."
        filters={[{ name: 'view', label: 'All', options: [...groups.filter((g) => g.users.length).map((g) => [`g${g.id}`, g.name] as const), ['admin', 'Super admin'], ['none', 'No permissions', 'alert'], ['off', 'Disabled']] }]} />
    </Page>
  )}</Load>
}

const GROUP_COLS = (sections: PermissionSection[]): Col<Group>[] => [
  { head: 'Group', value: (g) => g.name, cell: (g) => <span className="font-medium">{g.name}</span> },
  { head: 'People', value: (g) => g.users.length, cell: (g) => (g.users.length ? <Pair top={plural(g.users.length, 'person', 'people')} note={<span className="block max-w-72 truncate">{g.users.map((u) => u.name).join(', ')}</span>} /> : <Dash />) },
  ...sections.map((s): Col<Group> => ({ head: s.title, value: (g) => s.permissions.filter((p) => g.may.includes(p.key)).length, end: true, cell: (g) => { const has = s.permissions.filter((p) => g.may.includes(p.key)).length; return has ? `${has} of ${s.permissions.length}` : <Dash /> } })),
]
export function Groups({ nav }: { nav: Nav }) {
  const sections = useSections().data ?? [], cols = React.useMemo(() => GROUP_COLS(sections), [sections])
  return <Load query={useGroups()}>{(groups) => (
    <Page fill title="Permission groups" note="A group is a set of permissions for one kind of work. Change it once, and it changes for everyone in it." act={<Button onClick={() => nav.go('new:group')}><PlusIcon />New group</Button>}>
      <Listing id="groups" rows={groups} cols={cols} find="Group or person" look={(g) => `${g.name} ${g.users.map((u) => u.name).join(' ')}`} open={(g) => `group:${g.id}`} empty="No groups yet." />
    </Page>
  )}</Load>
}

// ---------------------------------------------------------------- permissions

/** Every permission in words. What comes from a group, or along with another permission, is ticked and cannot be taken off on its own. */
function Permissions({ sections, value, onChange, from = {}, off }: { sections: PermissionSection[]; value: Right[]; onChange: (to: Right[]) => void; from?: Partial<Record<Right, string>>; off?: boolean }) {
  const all = sections.flatMap((s) => s.permissions), named = (key: Right) => all.find((p) => p.key === key)!.name, chosen = all.filter((p) => value.includes(p.key))
  const because = (p: Permission) => { const by = chosen.find((x) => x.needs.includes(p.key)); return from[p.key] ? `From ${from[p.key]}` : by ? `Needed for "${by.name}"` : undefined }
  const flip = (p: Permission, on: boolean) => onChange(on ? [...new Set([...value, p.key, ...p.needs])] : value.filter((x) => x !== p.key))
  return <div className="grid items-start gap-4 @3xl/page:grid-cols-2">{sections.map((s) => { const free = s.permissions.filter((p) => p.mine && !from[p.key]), every = free.length > 0 && free.every((p) => value.includes(p.key)); return (
    <fieldset key={s.title} disabled={off} className="min-w-0 rounded-lg border">
      <div className="flex items-center justify-between gap-3 border-b bg-secondary px-3 py-1.5"><legend className="contents"><span className="text-[13px] font-semibold">{s.title}</span></legend>
        <button type="button" className={cn(link, 'text-xs disabled:opacity-40')} disabled={off || !free.length} onClick={() => onChange(every ? value.filter((x) => !s.permissions.some((p) => p.key === x)) : [...new Set([...value, ...free.flatMap((p) => [p.key, ...p.needs])])])}>{every ? 'Untick all' : 'Tick all'}</button></div>
      <ul>{s.permissions.map((p) => { const why = because(p), on = !!why || value.includes(p.key); return (
        <li key={p.key} className="border-t first:border-0"><label className={cn('flex items-start gap-2.5 px-3 py-1.5', off || why || (!p.mine && !on) ? 'cursor-default' : 'cursor-pointer hover:bg-muted')}>
          <input type="checkbox" data-skip checked={on} disabled={!!why || (!p.mine && !on)} onChange={(e) => flip(p, e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-(--primary)" />
          <span className="min-w-0 flex-1"><span className="block text-[13px] font-medium">{p.name}</span><span className="block text-xs text-muted-foreground">{p.note}</span></span>
          {(why || !p.mine) && <span className="max-w-36 text-end text-xs text-muted-foreground">{why ?? 'You do not have this yourself'}</span>}</label></li>) })}</ul>
      {/* The names are read out with their reason, so that a grey tick is understood. */}
      <span className="sr-only">{s.permissions.filter((p) => because(p)).map((p) => `${named(p.key)}: ${because(p)}`).join('. ')}</span>
    </fieldset>) })}</div>
}

// ---------------------------------------------------------------- one person

export const UserPage = ({ id }: { id?: number }) => {
  const groups = useGroups(), sections = useSections(), user = useQuery({ queryKey: [`accounts/users/${id}/`], queryFn: () => call<User>('GET', `accounts/users/${id}/`), enabled: !!id, refetchInterval: false })
  return <Load query={sections}>{(s) => <Load query={groups}>{(g) => (id ? <Load query={user}>{(u) => <UserForm key={u.id} user={u} groups={g} sections={s} />}</Load> : <UserForm groups={g} sections={s} />)}</Load>}</Load>
}
function UserForm({ user, groups, sections }: { user?: User; groups: Group[]; sections: PermissionSection[] }) {
  const { user: me, finish } = useDesk(), self = user?.id === me.id, all = sections.flatMap((s) => s.permissions)
  const [f, setF] = React.useState({ first_name: user?.first_name ?? '', last_name: user?.last_name ?? '', username: user?.username ?? '', email: user?.email ?? '', password: '' })
  const [active, setActive] = React.useState(user?.is_active ?? true), [admin, setAdmin] = React.useState(user?.is_admin ?? false), [member, setMember] = React.useState<number[]>(user?.groups ?? []), [extra, setExtra] = React.useState<Right[]>(user?.extra ?? [])
  const mine = groups.filter((g) => member.includes(g.id)), from = Object.fromEntries(all.flatMap((p) => { const by = mine.filter((g) => g.may.includes(p.key)); return by.length ? [[p.key, by.map((g) => g.name).join(', ')]] : [] })) as Partial<Record<Right, string>>
  const can = admin ? all.length : all.filter((p) => from[p.key] || extra.includes(p.key)).length
  // Someone who is not a super admin cannot change a person who may do more than they can.
  const beyond = !me.is_admin && !!user && !self && (user.is_admin || user.may.some((x) => !may(me, x))), locked = beyond || (self && !me.is_admin)
  const it = useSave({ f, active, admin, member, extra }, { ...(!f.first_name.trim() && { first_name: 'Enter the first name.' }), ...(!f.username.trim() && { username: 'Enter a username to sign in with.' }), ...(!user && !f.password && { password: 'Set a first password. They can change it later.' }) }, ['first_name', 'last_name', 'username', 'email', 'password'])
  const save = async () => {
    const access = locked ? {} : { is_admin: admin, groups: member, extra: extra.filter((x) => !from[x]) }
    const made = await send<User>(user ? 'PATCH' : 'POST', user ? `accounts/users/${user.id}/` : 'accounts/users/', { ...f, is_active: active, ...access })
    toast.success(user ? 'User saved' : `${made.name} can sign in now`, admin ? 'Super admin' : `Can do ${made.may.length} of ${all.length} things`); finish('users')
  }
  const text = (name: keyof typeof f, label: string, type = 'text', hint?: string) => <Field label={label} hint={hint} error={it.bad[name]}><Input type={type} autoComplete={type === 'password' ? 'new-password' : 'off'} autoCapitalize={name === 'username' ? 'none' : undefined} disabled={beyond} value={f[name]} onChange={(e) => setF({ ...f, [name]: e.target.value })} /></Field>
  return (
    <Page title={user ? user.name : 'New user'} record={user?.username} note={user ? undefined : 'Enter who it is, then pick a group for their work. Add single permissions only where someone needs more than their group.'}
      facts={user && <>{user.title}, {user.last_login ? `last signed in ${when(user.last_login)}` : 'has never signed in'}</>}>
      {beyond && <Note>{user.name} may do more than you, so only a super admin can change this person.</Note>}
      {self && !me.is_admin && <Note tone="plain">You cannot change your own permissions. Another administrator can.</Note>}
      <Form of={it} start={!user} onSave={save} className="grid gap-4"><Columns follow side={
        <Part title="Summary"><div className="flex items-center gap-3"><Avatar name={`${f.first_name} ${f.last_name}`.trim() || '?'} /><span className="min-w-0"><span className="block truncate font-semibold">{`${f.first_name} ${f.last_name}`.trim() || 'No name yet'}</span><span className="block truncate text-xs text-muted-foreground">{f.username || 'No username yet'}</span></span></div>
          <p className="mt-4 text-3xl font-semibold tracking-tight tabular-nums">{can}<span className="ms-1.5 text-sm font-normal text-muted-foreground">of {all.length} permissions</span></p>
          <ul className="mt-3 grid gap-2 border-t pt-3">{sections.map((s) => { const has = s.permissions.filter((p) => admin || from[p.key] || extra.includes(p.key)); return <li key={s.title} className="text-[13px]"><span className="flex justify-between gap-3 font-medium">{s.title}<span className="text-muted-foreground tabular-nums">{has.length} of {s.permissions.length}</span></span><span className="block text-xs text-muted-foreground">{has.length === s.permissions.length ? 'Everything' : has.map((p) => p.name).join(', ') || 'Nothing'}</span></li> })}</ul></Part>}>
        <Part title="Who it is"><div className="grid items-start gap-4 @lg/page:grid-cols-2">{text('first_name', 'First name')}{text('last_name', 'Last name (optional)')}{text('username', 'Username')}{text('email', 'Email (optional)', 'email', 'The daily alert email goes here.')}{text('password', user ? 'New password (optional)' : 'Password', 'password', 'At least 8 characters.')}
          <div className="self-center"><Tick checked={active} onChange={setActive}>Can sign in</Tick></div></div></Part>
        <Part title="Groups" more={member.length ? plural(member.length, 'group') : 'None picked'}>
          {me.is_admin && <label className={cn('mb-4 flex cursor-pointer items-start gap-3 rounded-lg border p-3', admin && 'border-primary bg-accent')}><input type="checkbox" data-skip checked={admin} disabled={self} onChange={(e) => setAdmin(e.target.checked)} className="mt-0.5 size-4 accent-(--primary)" /><span className="min-w-0"><span className="flex items-center gap-1.5 text-sm font-medium"><ShieldCheckIcon className="size-4" />Super admin</span><span className="block text-xs text-muted-foreground">Can do everything, also what is added later. Groups and permissions are then not needed.{self && ' You cannot take this away from yourself.'}</span></span></label>}
          {!admin && (groups.length ? <ul className="grid gap-2 @lg/page:grid-cols-2">{groups.map((g) => { const on = member.includes(g.id), out = locked || (!on && !me.is_admin && g.may.some((x) => !may(me, x))); return <li key={g.id}><label className={cn('flex h-full items-start gap-3 rounded-lg border p-3', on && 'border-primary bg-accent', out ? 'opacity-60' : 'cursor-pointer hover:border-primary')}><input type="checkbox" data-skip checked={on} disabled={out} onChange={(e) => setMember(e.target.checked ? [...member, g.id] : member.filter((x) => x !== g.id))} className="mt-0.5 size-4 shrink-0 accent-(--primary)" /><span className="min-w-0"><span className="block text-sm font-medium">{g.name}</span><span className="block text-xs text-muted-foreground">{all.filter((p) => g.may.includes(p.key) && !all.some((x) => g.may.includes(x.key) && x.needs.includes(p.key))).map((p) => p.name).join(', ') || 'No permissions yet'}</span></span></label></li> })}</ul> : <p className="text-[13px] text-muted-foreground">There are no groups yet.</p>)}
          {!admin && !locked && <div className="mt-3 flex flex-wrap items-center gap-3"><NewGroup sections={sections} onMade={(g) => setMember([...member, g.id])} /><span className="text-xs text-muted-foreground">No group fits? Make one here. What you typed for this person stays.</span></div>}
        </Part>
        {!admin && <Part title="Single permissions" more={extra.filter((x) => !from[x]).length ? `${extra.filter((x) => !from[x]).length} of their own` : 'Only what the groups give'}><Permissions sections={sections} value={extra} onChange={setExtra} from={from} off={locked} /></Part>}
      </Columns>{!beyond && <PageBar of={it}>{user ? 'Save user' : 'Create user'}</PageBar>}</Form>
    </Page>
  )
}

// ---------------------------------------------------------------- one group

/** Makes a group without leaving the person who needs it. */
function NewGroup({ sections, onMade }: { sections: PermissionSection[]; onMade: (g: Group) => void }) {
  const [open, setOpen] = React.useState(false)
  return <><Button type="button" data-skip size="sm" variant="outline" onClick={() => setOpen(true)}><PlusIcon />New group</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent aria-describedby={undefined} className="max-h-[calc(100dvh-2rem)] max-w-4xl overflow-y-auto"><DialogTitle>New permission group</DialogTitle>{open && <NewGroupForm sections={sections} onMade={(g) => { setOpen(false); onMade(g) }} />}</DialogContent></Dialog></>
}
function NewGroupForm({ sections, onMade }: { sections: PermissionSection[]; onMade: (g: Group) => void }) {
  const [name, setName] = React.useState(''), [value, setValue] = React.useState<Right[]>([]), it = useSave({ name, value }, groupLacks(name, value), ['name'])
  return <Form of={it} onSave={async () => { const made = await send<Group>('POST', 'accounts/groups/', { name, may: value }); toast.success(`${made.name} is made and picked`); onMade(made) }} className="@container/page grid gap-4">
    <Field label="Name" error={it.bad.name} hint="The kind of work, such as Accounts."><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
    <Permissions sections={sections} value={value} onChange={setValue} />{it.bad.may && <p role="alert" className="text-sm font-medium text-destructive">{it.bad.may}</p>}
    <div className="sticky -bottom-6 -mx-6 -mb-6 border-t bg-popover px-6 py-3"><SaveBar of={it}>Create group</SaveBar></div></Form>
}
const groupLacks = (name: string, value: Right[]) => ({ ...(!name.trim() && { name: 'Give the group a name, such as Accounts.' }), ...(!value.length && { may: 'Tick at least one thing these people may do.' }) })

export const GroupPage = ({ id, nav }: { id?: number; nav: Nav }) => {
  const sections = useSections(), group = useQuery({ queryKey: [`accounts/groups/${id}/`], queryFn: () => call<Group>('GET', `accounts/groups/${id}/`), enabled: !!id, refetchInterval: false })
  return <Load query={sections}>{(s) => (id ? <Load query={group}>{(g) => <GroupForm key={g.id} group={g} sections={s} nav={nav} />}</Load> : <GroupForm sections={s} nav={nav} />)}</Load>
}
function GroupForm({ group, sections, nav }: { group?: Group; sections: PermissionSection[]; nav: Nav }) {
  const { user: me, finish } = useDesk(), [name, setName] = React.useState(group?.name ?? ''), [value, setValue] = React.useState<Right[]>(group?.may ?? [])
  const inIt = !!group && me.groups.includes(group.id), locked = !me.is_admin && !!group && (inIt || group.may.some((x) => !may(me, x)))
  const it = useSave({ name, value }, groupLacks(name, value), ['name'])
  const save = async () => { const made = await send<Group>(group ? 'PATCH' : 'POST', group ? `accounts/groups/${group.id}/` : 'accounts/groups/', { name, may: value }); toast.success(group ? 'Group saved' : `${made.name} is ready to give to people`); finish('groups') }
  return (
    <Page title={group ? group.name : 'New permission group'} record={group?.name} note={group ? undefined : 'Name the kind of work, then tick what those people may do.'} facts={group && `${plural(value.length, 'permission')}, ${plural(group.users.length, 'person', 'people')}`}
      act={group && !locked && group.users.length === 0 && <FormButton label="Delete group" title={`Delete ${group.name}?`} note="Nobody is in this group, so nobody loses anything." fields={[]} danger button="Delete group" done="Group deleted" onSubmit={async () => { await send('DELETE', `accounts/groups/${group.id}/`); finish('groups') }} />}>
      {locked && <Note>{inIt ? 'You are in this group yourself, so only another administrator can change it.' : 'This group may do more than you, so only a super admin can change it.'}</Note>}
      {!locked && !!group?.users.length && <Note tone="plain">A change here works at once for {group.users.map((u) => u.name).join(', ')}.</Note>}
      <Form of={it} start={!group} onSave={save} className="grid gap-4"><Columns side={<Part title="People in this group">{group?.users.length ? <ul className="-my-1">{group.users.map((u) => <li key={u.id} className="flex items-center gap-2.5 border-t py-2 first:border-0"><Avatar name={u.name} size="sm" /><button type="button" className={link} onClick={() => nav.go(`user:${u.id}`)}>{u.name}</button></li>)}</ul> : <p className="text-[13px] text-muted-foreground">Nobody yet. Open a user to put them in this group.</p>}</Part>}>
        <Part title="Group"><Field label="Name" error={it.bad.name} className="max-w-md"><Input disabled={locked} value={name} onChange={(e) => setName(e.target.value)} /></Field></Part>
        <Part title="What it allows" more={`${value.length} of ${sections.reduce((a, s) => a + s.permissions.length, 0)}`}><Permissions sections={sections} value={value} onChange={setValue} off={locked} />{it.bad.may && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{it.bad.may}</p>}</Part>
      </Columns>{!locked && <PageBar of={it}>{group ? 'Save group' : 'Create group'}</PageBar>}</Form>
    </Page>
  )
}
