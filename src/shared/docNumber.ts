export function docNumberPeriod(date: Date): string {
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  return `${yyyy}${mm}`
}

// Key by the visible code so templates that share a code cannot issue duplicates.
export function companyDocSeries(code: string, date: Date): string {
  return `company-series:${docNumberPeriod(date)}:${code}`
}

// N distinguishes a new company's series even when the old series used the
// same form code and month. Each series still resets monthly.
export function formatDocNumber(prefix: string, date: Date, seq: number, companySeries = false): string {
  const seqStr = String(seq).padStart(4, '0')
  const period = docNumberPeriod(date)
  const number = `${period}-${companySeries ? 'N-' : ''}${seqStr}`
  // No form code → just YYYYMM-0001 (avoid showing the form's internal id).
  return prefix.trim() ? `${prefix.trim()}-${number}` : number
}

export function isCompanyDocNumber(docNumber: string): boolean {
  return /-\d{6}-N-\d{4,}(?:-R\d+)?$/.test(docNumber)
}

// A document that was signed and found wrong is corrected by issuing a new one
// in its place. The new one keeps the number it replaces and adds the round of
// correction, so the two are read as one document put right rather than two
// claims: GAC69-005-202611-0048 → …-0048-R1 → …-0048-R2.
const REVISION = /-R(\d+)$/i

export function reviseDocNumber(docNumber: string): string {
  const n = docNumber.trim()
  const m = REVISION.exec(n)
  return m ? n.replace(REVISION, `-R${Number(m[1]) + 1}`) : `${n}-R1`
}

// Which round of correction a number is on — 0 for a document never corrected.
export function revisionOf(docNumber: string): number {
  return Number(REVISION.exec(docNumber.trim())?.[1] ?? 0)
}

// The number without its round of correction: what every revision of the same
// document has in common.
export function baseDocNumber(docNumber: string): string {
  return docNumber.trim().replace(REVISION, '')
}
