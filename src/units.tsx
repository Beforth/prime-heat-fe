import { may, send, useApi, type ItemRef, type OrderLine, type Unit } from './api'
import { Badge } from './components/ui/badge'
import { PlusIcon } from './components/ui/icons'
import { Listing, type Col } from './listing'
import { FormButton, Load, Page, n, useDesk, type FieldSpec, type Values } from './parts'

// Units of measure. Stock is counted in the unit material is used in. Vendors may sell it in another.

/* oxlint-disable react/only-export-components */
export const useUnits = () => useApi<Unit[]>('units/').data ?? []
/** How many decimals a unit is typed with. */
export const usePlaces = () => { const units = useUnits(); return (uom: string) => units.find((u) => u.code === uom)?.decimals ?? 3 }
export const buyUnit = (i: ItemRef) => i.buy_uom || i.uom
/** "1 box = 25 nos", or nothing for what is bought and used in one unit. */
export const conversion = (i: ItemRef) => (i.buy_uom ? `${n(i.buy_part)} ${i.buy_uom} = ${n(i.use_part)} ${i.uom}` : '')
/** What a quantity from the vendor comes to in the unit it is used in. The server works it out in the same way. */
export const toUse = (quantity: number, by: { buy_part: number; use_part: number }, places: number) => Math.round(((quantity * by.use_part) / by.buy_part) * 10 ** places + 1e-7) / 10 ** places
/** The using unit below what the vendor delivers. */
export const alsoUsed = (l: OrderLine, quantity: number) => (l.buy_uom === l.item.uom ? undefined : `${n(quantity)} ${l.item.uom}`)

/** The unit fields of an item. */
export function useUnitFields(now?: ItemRef): FieldSpec[] {
  const units = useUnits(), options = units.filter((u) => u.active || u.code === now?.uom || u.code === now?.buy_uom).map((u) => [u.code, u.name.toLowerCase() === u.code.toLowerCase() ? u.code : `${u.code}, ${u.name}`] as const)
  return [
    { name: 'uom', label: 'Used in', type: 'choice', options: [['', 'Pick a unit'], ...options], hint: 'Stock, requests and slips count in this unit. It cannot change once the item has stock.' },
    { name: 'buy_uom', label: 'Bought in', type: 'choice', optional: true, bare: true, options: [['', 'The same unit'], ...options], check: (v) => v.buy_uom !== '' && v.buy_uom === v.uom && 'This is the unit it is used in. Pick "The same unit".', hint: 'The unit of the vendor, for orders and rates.' },
    { name: 'buy_part', with: 'use_part', label: 'Conversion', type: 'ratio', show: (v) => v.buy_uom !== '', check: (v) => !(Number(v.buy_part) > 0 && Number(v.use_part) > 0) && 'Fill in both numbers.', hint: 'For steel by weight an average is enough. The store enters the real quantity when it arrives.' },
  ]
}

const DECIMALS = [['0', 'Whole numbers only'], ['1', '1 decimal'], ['2', '2 decimals'], ['3', '3 decimals']] as const
const fields: FieldSpec[] = [{ name: 'code', label: 'Unit', hint: 'Short, as it is printed: kg, nos, box.' }, { name: 'name', label: 'Full name' }, { name: 'decimals', label: 'Counted in', type: 'choice', options: DECIMALS, hint: 'Whole numbers for what cannot be half, such as nos or box.' }]
const COLS: Col<Unit>[] = [
  { head: 'Unit', value: (u) => u.code, cell: (u) => <span className="font-medium">{u.code}</span> }, { head: 'Full name', value: (u) => u.name, cell: (u) => u.name }, { head: 'Counted in', value: (u) => u.decimals, cell: (u) => DECIMALS[u.decimals]![1] },
  { head: 'Items', value: (u) => u.items, end: true, cell: (u) => u.items }, { head: 'Status', value: (u) => String(u.active), cell: (u) => <Badge variant={u.active ? 'success' : 'default'}>{u.active ? 'Active' : 'Not active'}</Badge> },
]
export function Units() {
  const edit = may(useDesk().user, 'edit_items'), body = (v: Values) => ({ ...v, decimals: Number(v.decimals) })
  return <Load query={useApi<Unit[]>('units/')}>{(units) => (
    <Page fill title="Units" note="What material is counted in. An item can be bought in one unit and used in another, which is set on the item." act={edit && <FormButton label="New unit" icon={<PlusIcon />} variant="primary" title="New unit" fields={fields} button="Create unit" done="Unit created" onSubmit={(v) => send('POST', 'units/', body(v))} />}>
      <Listing id="units" rows={units} cols={COLS} find="Unit or name" look={(u) => `${u.code} ${u.name}`} empty="No units yet." action={edit ? (u) => <FormButton label="Edit" size="sm" title={u.code} note={u.items ? `A new name shows at once on ${n(u.items)} items and their orders.` : undefined} fields={[...fields, { name: 'active', label: 'Active', type: 'check' }]} initial={{ code: u.code, name: u.name, decimals: String(u.decimals), active: u.active }} button="Save" done="Unit saved" onSubmit={(v) => send('PATCH', `units/${u.id}/`, body(v))} /> : undefined} />
    </Page>
  )}</Load>
}
