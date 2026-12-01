import type { DocSignature } from '../types/schema'

// Signing in order: the lines of a document are signed one after another, in
// the order the form lists its signature lines (each line carries it as seq
// when it is sent). A line is someone's turn when no line before it is still
// waiting. The database holds the same rule (sign_turn_ok in
// supabase/2026-12-01-sequential-signing.sql); notify-signers/mail.ts has its
// own copy for the emails.
//
// Lines sent before they had a seq keep the order they were sent in, with the
// requester's line first — the same rule as the database's.

function key(s: DocSignature, index: number): number {
  if (typeof s.seq === 'number') return s.seq
  return s.blockId === 'requester' ? -1 : index + 1
}

/** The lines in signing order. */
export function inOrder(sigs: DocSignature[] | undefined): DocSignature[] {
  return (sigs ?? []).map((s, i) => ({ s, k: key(s, i) })).sort((a, b) => a.k - b.k).map(x => x.s)
}

/** The line whose turn it is: the first one still waiting. */
export function currentTurn(sigs: DocSignature[] | undefined): DocSignature | undefined {
  return inOrder(sigs).find(s => s.status === 'pending')
}

/** Is it `uid`'s turn on this document — their line is the one waiting. */
export function isMyTurn(sigs: DocSignature[] | undefined, uid: string): boolean {
  return currentTurn(sigs)?.assignedUid === uid
}

export type LineState = 'signed' | 'now' | 'queued'
/** Every line with where it stands: signed, the one waited on now, or still to come. */
export function signQueue(sigs: DocSignature[] | undefined): { line: DocSignature; state: LineState }[] {
  const now = currentTurn(sigs)
  return inOrder(sigs).map(line => ({ line, state: line.status === 'signed' ? 'signed' : line === now ? 'now' : 'queued' }))
}
