import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'

// The app's single theme. Every page builds from these tokens and components so
// cards, buttons, fields and tables look the same everywhere.
//
// Palette: the Harbor set defined in tailwind.config.js — clay (navy) for
// anything the user acts on, stone for surfaces and text, olive/ochre/brick
// where a colour has to carry meaning. Those names deliberately do not
// describe the colours, so the whole app can be re-toned by editing the
// palette in one place, without touching a class name anywhere else.
export const ui = {
  // surfaces
  card: 'rounded-2xl border border-stone-200/60 bg-white p-4 sm:p-6 shadow-[0_2px_8px_rgba(0,0,0,0.04),0_20px_50px_-28px_rgba(22,32,36,0.20)]',
  cardTitle: 'text-[15px] font-semibold text-stone-900',
  hint: 'text-xs text-stone-500',
  // form fields
  label: 'mb-1.5 block text-xs font-medium text-stone-500',
  input: 'w-full rounded-xl border border-stone-200/60 bg-white px-3.5 py-2.5 text-sm text-stone-800 transition-all placeholder:text-stone-400 hover:border-stone-300 focus:border-clay-600 focus:outline-none focus:ring-2 focus:ring-clay-600/15 disabled:bg-stone-50 disabled:text-stone-400',
  inputSm: 'rounded-xl border border-stone-200/60 bg-white px-3 py-1.5 text-sm text-stone-800 transition-all placeholder:text-stone-400 hover:border-stone-300 focus:border-clay-600 focus:outline-none focus:ring-2 focus:ring-clay-600/15',
  // buttons
  btnPrimary: 'inline-flex items-center justify-center gap-2 rounded-xl bg-clay-600 px-4 py-2.5 text-sm font-medium text-white shadow-[0_4px_12px_-4px_rgba(27,122,75,0.55)] transition-colors hover:bg-clay-700 focus:outline-none focus:ring-2 focus:ring-clay-600/30 disabled:bg-stone-300',
  btnSecondary: 'inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 transition-colors hover:border-stone-300 hover:bg-stone-50 disabled:opacity-60',
  btnDashed: 'inline-flex items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-600 transition-colors hover:border-clay-600 hover:text-clay-700 disabled:opacity-40',
  btnGhost: 'inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900',
  // tables
  tableWrap: 'scroll-slim overflow-x-auto rounded-2xl border border-stone-200/60 bg-white shadow-[0_2px_8px_rgba(0,0,0,0.04),0_20px_50px_-28px_rgba(22,32,36,0.20)]',
  // the same card when something sits under the table inside it (a pager):
  // the card holds the frame, tableScroll scrolls the table alone
  tableCard: 'overflow-hidden rounded-2xl border border-stone-200/60 bg-white shadow-[0_2px_8px_rgba(0,0,0,0.04),0_20px_50px_-28px_rgba(22,32,36,0.20)]',
  tableScroll: 'scroll-slim overflow-x-auto',
  table: 'w-full text-sm',
  // plain grey: nothing in the header competes with the rows
  thead: 'border-b border-stone-200 bg-stone-50/70 text-stone-500',
  th: 'whitespace-nowrap px-4 py-3 text-left text-xs font-semibold',
  tbody: 'divide-y divide-stone-100',
  tr: 'transition-colors hover:bg-stone-50/70',
  td: 'px-4 py-2.5 text-stone-700',
  // the ruled table of ประวัติการพิมพ์ทั้งหมด, shared by every list that looks like it:
  // grid lines, a sticky grey header, roomier rows (two lines in most cells)
  gridTable: 'w-full border-collapse text-sm',
  gridThead: 'sticky top-0 z-10 border-b border-stone-300 bg-stone-100',
  gridTh: 'whitespace-nowrap border-r border-stone-200 px-4 py-3 text-left text-xs font-semibold text-stone-700',
  gridTd: 'border-r border-stone-200 px-4 py-3.5 text-stone-700',
  gridTbody: 'divide-y divide-stone-200',
  emptyCell: 'px-4 py-10 text-center text-sm text-stone-400',
} as const

// Page title row: optional back button, icon tile, title + subtitle, actions on the right.
export function PageHeader({ icon, title, subtitle, onBack, actions }: {
  icon?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  onBack?: () => void
  actions?: ReactNode
}) {
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-600 transition-colors hover:border-stone-300 hover:text-stone-900"
        >
          <ArrowLeft size={16} /> กลับ
        </button>
      )}
      {icon && <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-clay-500 to-clay-700 text-white shadow-[0_6px_16px_-6px_rgba(27,122,75,0.6)]">{icon}</div>}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-lg font-semibold text-stone-900 sm:text-xl">{title}</h1>
        {subtitle && <p className="truncate text-sm text-stone-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">{actions}</div>}
    </div>
  )
}

// A tone name says what a badge MEANS. The badge itself stays grey — words on
// a light grey ground — and only a small dot carries the tone, as the
// document status does (StatusBadge).
const BADGE_TONES = {
  gray: '',
  blue: 'bg-clay-600',
  green: 'bg-olive-600',
  amber: 'bg-ochre-500',
  red: 'bg-brick-500',
} as const

// A card or section heading: the same icon tile in front of every one, so a
// page of sections reads as one set.
export function SectionTitle({ icon, children, className = '' }: { icon: ReactNode; children: ReactNode; className?: string }) {
  return (
    <h2 className={`flex items-center gap-2.5 text-[15px] font-semibold text-stone-900 ${className}`}>
      <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-stone-600">{icon}</span>
      {children}
    </h2>
  )
}

export function Badge({ tone = 'gray', children }: { tone?: keyof typeof BADGE_TONES; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-700">
      {BADGE_TONES[tone] && <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${BADGE_TONES[tone]}`} />}
      {children}
    </span>
  )
}
