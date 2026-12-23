import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { Signer } from '../data/submissions'

interface Props {
  value: string
  onChange: (uid: string) => void
  signers: Signer[]
  className?: string
  emptyLabel?: string   // an option at the top of the list that picks nobody
  ariaLabel?: string
}

// Names in dictionary order: Thai ก–ฮ first (a leading เ แ โ ใ ไ sorts under
// its consonant, as in a Thai dictionary), then English A–Z.
const byThaiName = new Intl.Collator('th')

// A searchable signer picker: type to filter, click to select; a ✕ after the
// chosen name takes it off again (nobody — the line is signed on paper).
export default function SignerSelect({ value, onChange, signers, className, emptyLabel, ariaLabel }: Props) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const selected = signers.find(s => s.uid === value)

  useEffect(() => {
    function onDoc(e: MouseEvent) { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  const matches = signers
    // by name or nickname — people are often known by the nickname
    .filter(s => `${s.name} ${s.nickname ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => byThaiName.compare(a.name, b.name))

  return (
    <div ref={ref} className="relative">
      <input
        className={`${className ?? ''}${selected && !open ? ' pr-9' : ''}`}
        aria-label={ariaLabel}
        placeholder="พิมพ์ค้นหาผู้เซ็น…"
        value={open ? q : (selected?.name ?? '')}
        onFocus={() => { setOpen(true); setQ('') }}
        onChange={e => { setQ(e.target.value); setOpen(true) }}
      />
      {selected && !open && (
        <button
          type="button"
          aria-label={`ล้างชื่อผู้เซ็น ${selected.name}`}
          title="เอาชื่อออก"
          onClick={() => { onChange(''); setQ('') }}
          className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-clay-600/30"
        >
          <X size={14} />
        </button>
      )}
      {open && (
        <div className="absolute z-20 mt-1 max-h-56 w-full min-w-[220px] overflow-auto rounded-lg border border-stone-200 bg-white shadow-lg">
          {emptyLabel && !q.trim() && (
            <button
              type="button"
              className={`block w-full border-b border-stone-100 px-3 py-2 text-left text-sm text-stone-500 hover:bg-stone-50 ${!value ? 'bg-stone-50 font-medium' : ''}`}
              onClick={() => { onChange(''); setOpen(false); setQ('') }}
            >
              {emptyLabel}
            </button>
          )}
          {matches.length === 0 && <div className="px-3 py-2 text-sm text-stone-400">ไม่พบผู้เซ็น</div>}
          {matches.map(s => (
            <button
              key={s.uid}
              type="button"
              className={`block w-full px-3 py-2 text-left text-sm hover:bg-clay-50 ${s.uid === value ? 'bg-clay-50 font-medium text-clay-700' : ''}`}
              onClick={() => { onChange(s.uid); setOpen(false); setQ('') }}
            >
              {s.name}
              {s.nickname && <span className="ml-1.5 text-stone-500">({s.nickname})</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
