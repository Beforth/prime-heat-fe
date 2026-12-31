import * as React from 'react'

import { send, useApi } from './api'
import logo from './assets/logo.webp'
import { Button } from './components/ui/button'
import { MailIcon } from './components/ui/icons'
import { Input, Textarea } from './components/ui/input'
import { Field } from './components/ui/label'
import { toast } from './components/ui/toast'
import { NumberInput } from './number-input'
import { Columns, Form, Load, Page, PageBar, Part, useDesk, useSave } from './parts'

// What the company sets for everyone. The server keeps it, so nothing of this stands in a file on the server.

interface Company { name: string; address: string; gstin: string; order_terms: string; approval_limit: number; slow_days: number; idle_days: number; email_host: string; email_port: number; email_user: string; email_from: string; has_password: boolean }

export const Settings = () => <Load query={useApi<Company>('settings/')}>{(c) => <SettingsForm c={c} />}</Load>

function SettingsForm({ c }: { c: Company }) {
  const { user } = useDesk(), [f, setF] = React.useState(() => ({ name: c.name, address: c.address, gstin: c.gstin, order_terms: c.order_terms, approval_limit: String(c.approval_limit), slow_days: String(c.slow_days), idle_days: String(c.idle_days), email_host: c.email_host, email_port: String(c.email_port), email_user: c.email_user, email_from: c.email_from, email_password: '' })), [testing, setTesting] = React.useState(false)
  const set = (part: Partial<typeof f>) => setF({ ...f, ...part }), mail = !!f.email_host.trim(), moved = f.email_host.trim() !== c.email_host || f.email_user.trim() !== c.email_user
  const it = useSave(f, {
    ...(!f.name.trim() && { name: 'Enter the name of the company.' }), ...(f.gstin.trim() && !/^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/i.test(f.gstin.trim()) && { gstin: 'A GSTIN has 15 characters, such as 27ABCDE1234F1Z5.' }),
    ...(f.approval_limit === '' && { approval_limit: 'Enter an amount. 0 means every order needs approval.' }), ...(!(Number(f.slow_days) >= 1) && { slow_days: 'Enter the number of days.' }), ...(!(Number(f.idle_days) > Number(f.slow_days)) && { idle_days: 'This must be more than the days for slow-moving.' }),
    ...(mail && !f.email_from.trim() && { email_from: 'Enter the address the emails come from.' }), ...(mail && !(Number(f.email_port) >= 1) && { email_port: 'Usually 587.' }), ...(mail && moved && c.has_password && !f.email_password && { email_password: 'The server or user is new, so type its password too.' }),
  }, ['name', 'address', 'gstin', 'order_terms', 'approval_limit', 'slow_days', 'idle_days', 'email_host', 'email_port', 'email_user', 'email_from', 'email_password'])
  const save = async () => { await send('PATCH', 'settings/', { ...f, name: f.name.trim(), email_host: f.email_host.trim(), email_user: f.email_user.trim(), email_from: f.email_from.trim(), ...(!mail && { email_port: '587' }) }); toast.success('Settings saved') }
  const test = async () => { setTesting(true); try { const { to } = await send<{ to: string }>('POST', 'settings/test-email/'); toast.success('Test email sent', `Look in the inbox of ${to}`) } catch (e) { toast.error((e as Error).message) } setTesting(false) }
  type Key = keyof typeof f
  const text = (name: Key, label: string, hint?: string, props?: React.ComponentProps<typeof Input>) => <Field label={label} hint={hint} error={it.bad[name]}><Input autoComplete="off" value={f[name]} onChange={(e) => set({ [name]: e.target.value })} {...props} /></Field>
  const number = (name: Key, label: string, hint: string, places = 0) => <Field label={label} hint={hint} error={it.bad[name]}><NumberInput places={places} value={f[name]} onValue={(v) => set({ [name]: v })} /></Field>
  const long = (name: Key, label: string, hint: string, rows: number) => <Field label={label} hint={hint} error={it.bad[name]}><Textarea rows={rows} value={f[name]} onChange={(e) => set({ [name]: e.target.value })} /></Field>, two = 'grid items-start gap-4 @lg/page:grid-cols-2'
  return (
    <Page title="Company settings" note="These hold for everyone. Orders and stock that were entered before stay as they are.">
      <Form of={it} onSave={save} className="grid gap-4"><Columns follow side={
        <Part title="On your papers"><div className="rounded-md border bg-white p-4 text-[#0d1117]"><img src={logo} alt="" className="h-7" /><p className="mt-2 text-[13px] font-semibold">{f.name || 'Company name'}</p><p className="text-xs whitespace-pre-line">{f.address}</p>{f.gstin && <p className="text-xs">GSTIN {f.gstin.toUpperCase()}</p>}{!f.address && !f.gstin && <p className="text-xs text-[#55617a]">The address and GSTIN appear here.</p>}</div>
          <p className="mt-3 text-xs text-muted-foreground">This stands at the top of every order, GRN, slip, voucher and report.</p></Part>}>
        <Part title="Company"><div className={two}>{text('name', 'Company name')}{text('gstin', 'GSTIN (optional)', undefined, { maxLength: 15, className: 'uppercase placeholder:normal-case' })}<div className="@lg/page:col-span-2">{long('address', 'Address (optional)', 'As it should be printed, one line below the other.', 3)}</div></div></Part>
        <Part title="Purchase Orders"><div className="grid gap-4"><div className={two}>{number('approval_limit', 'Orders above this need approval, ₹', '0 means every order. Someone with "Approve orders" can always order.', 2)}</div>{long('order_terms', 'Terms on every order (optional)', 'For example delivery, payment and inspection terms.', 4)}</div></Part>
        <Part title="Stock that does not move"><div className={two}>{number('slow_days', 'Slow-moving after, days', 'Nothing was given out for this long.')}{number('idle_days', 'Non-moving after, days', 'Both are used in the slow-moving stock report.')}</div></Part>
        <Part title="Email" more={c.email_host ? 'On' : 'Off'}><p className="mb-4 text-[13px] text-muted-foreground">Every morning at 08:00 each person gets an email with what waits for them. Leave the mail server empty to send none.</p>
          <div className={two}>{text('email_host', 'Mail server (optional)', 'For example smtp.gmail.com')}{mail && <>{text('email_port', 'Port', 'Usually 587.', { inputMode: 'numeric', maxLength: 5 })}{text('email_user', 'User name', 'Often the whole email address.')}
            <Field label={c.has_password ? 'Password (saved)' : 'Password'} hint={c.has_password ? 'Leave this empty to keep the saved one.' : 'Gmail needs an app password, not the one you sign in with.'} error={it.bad.email_password}><Input type="password" autoComplete="new-password" value={f.email_password} onChange={(e) => set({ email_password: e.target.value })} /></Field>
            {text('email_from', 'Emails come from', undefined, { type: 'email' })}</>}</div>
          {c.email_host && <div className="mt-4 flex flex-wrap items-center gap-3"><Button type="button" data-skip variant="outline" loading={testing} disabled={it.dirty} onClick={() => void test()}><MailIcon />Send a test email</Button><span className="text-xs text-muted-foreground">{it.dirty ? 'Save first, then test.' : user.email ? `It goes to ${user.email}.` : 'Add an email address to your own user first.'}</span></div>}</Part>
      </Columns><PageBar of={it}>Save settings</PageBar></Form>
    </Page>
  )
}
