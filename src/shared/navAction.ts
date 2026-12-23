// How the page now showing was reached. The router tells main.tsx on every
// change; the lists ask here whether the person came BACK to them (the browser's
// back, or the app's own กลับ, which goes back one step) or arrived on them
// afresh from a menu or a link.
//
// It is kept apart from the router's React context so that anything which
// asks — a hook under test, a component outside a router — still gets an
// answer. Before the router has said anything, the page was opened directly or
// refreshed, which counts as coming back to it.
export type NavAction = 'POP' | 'PUSH' | 'REPLACE'

let action: NavAction = 'POP'

export function setNavAction(next: NavAction): void { action = next }

// True on back/forward and on a refresh; false on a click through to the page.
export function cameBack(): boolean { return action === 'POP' }
