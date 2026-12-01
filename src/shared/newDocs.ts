import { useEffect, useState } from 'react'

// Documents saved since this person last opened their history — counted on the
// ประวัติ menu, so a save is seen to have gone somewhere, and marked ใหม่ on
// the history page, where looking at them clears the count. Kept in this
// browser, per person.

const key = (uid: string) => `newDocs:${uid}`
const EVENT = 'newdocs-changed'

export function readNewDocs(uid: string): string[] {
  if (!uid) return []
  try { return JSON.parse(localStorage.getItem(key(uid)) ?? '[]') as string[] } catch { return [] }
}
function write(uid: string, ids: string[]) {
  try { localStorage.setItem(key(uid), JSON.stringify(ids)) } catch { /* private window: no count */ }
  window.dispatchEvent(new Event(EVENT))
}

/** A document just saved for the first time. */
export function addNewDoc(uid: string, id: string): void {
  if (!uid || !id) return
  const ids = readNewDocs(uid)
  if (!ids.includes(id)) write(uid, [...ids, id])
}

/** The history page has been opened: nothing is new any more. */
export function clearNewDocs(uid: string): void {
  if (uid && readNewDocs(uid).length) write(uid, [])
}

/** How many documents are new, kept current across the app and other tabs. */
export function useNewDocCount(uid: string | undefined): number {
  const [n, setN] = useState(() => readNewDocs(uid ?? '').length)
  useEffect(() => {
    const update = () => setN(readNewDocs(uid ?? '').length)
    update()
    window.addEventListener(EVENT, update)
    window.addEventListener('storage', update)
    return () => { window.removeEventListener(EVENT, update); window.removeEventListener('storage', update) }
  }, [uid])
  return n
}
