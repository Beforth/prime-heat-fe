import * as React from 'react'

// The open page, and the check that nobody leaves it with unsaved work. The address is #page or #page:id.

const unsaved = new Set<string>(), listeners = new Set<() => void>()
const address = () => decodeURIComponent(location.hash.slice(1)) || 'home'
/** Where the browser stands in its own list of pages. Older browsers do not say. */
const place = () => (window as { navigation?: { currentEntry?: { index: number } | null } }).navigation?.currentEntry?.index
const tell = () => listeners.forEach((f) => f())
const listen = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }

let at = address(), index = place(), wanted: { to: string; step: number } | null = null

addEventListener('hashchange', () => {
  const to = address(), now = place(), step = index != null && now != null ? now - index : 0
  if (to === at) { index = now; return }
  if (unsaved.size) {
    // The form stays on screen with its own address, and the question is asked first.
    wanted = { to, step }
    if (step) history.go(-step); else history.replaceState(null, '', `#${at}`)
    return tell()
  }
  at = to; index = now; wanted = null; tell()
})
// Closing the browser tab asks too. The browser writes that question itself.
addEventListener('beforeunload', (e) => { if (unsaved.size) e.preventDefault() })

export const useAddress = () => React.useSyncExternalStore(listen, () => at)
/** The page someone wants to open while something is unsaved. */
export const useLeaving = () => React.useSyncExternalStore(listen, () => wanted)
export const stay = () => { wanted = null; tell() }
export function leave() {
  const go = wanted
  unsaved.clear(); wanted = null; tell()
  if (go?.step) history.go(go.step); else if (go) location.hash = go.to
}
/** Called when everything on the page is saved, just before it opens the next one. */
export const allSaved = () => unsaved.clear()
export function useUnsaved(on: boolean) {
  const id = React.useId()
  React.useEffect(() => { if (!on) return; unsaved.add(id); return () => { unsaved.delete(id) } }, [on, id])
}
