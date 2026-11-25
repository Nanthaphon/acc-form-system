// Who this person sent each line to last time, so the next document starts with
// the same people picked — the same head and the same accounts most of the time,
// not a search through everyone again. Kept in this browser, per person, per
// form (and per line on any form, for a form not sent before). '' is a line
// they chose to leave for pen on paper, which is remembered too.

type Store = Record<string, string>
const storeKey = (uid: string) => `lastSigners:${uid}`

function read(uid: string): Store {
  try { return JSON.parse(localStorage.getItem(storeKey(uid)) ?? '{}') as Store } catch { return {} }
}

/** The signer picked for this line last time: their uid, '' for paper, undefined if never. */
export function recallSigner(uid: string, formType: string, blockId: string): string | undefined {
  const s = read(uid)
  return s[`${formType}:${blockId}`] ?? s[`*:${blockId}`]
}

/** Keep what was just sent: line → uid ('' = left for paper). */
export function rememberSigners(uid: string, formType: string, picks: Record<string, string>): void {
  if (!uid) return
  const s = read(uid)
  for (const [blockId, signer] of Object.entries(picks)) {
    s[`${formType}:${blockId}`] = signer
    s[`*:${blockId}`] = signer
  }
  try { localStorage.setItem(storeKey(uid), JSON.stringify(s)) } catch { /* private window: nothing kept */ }
}
