import { useEffect } from 'react'
import { ChevronLeft, ChevronRight, Info, Megaphone } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { PageHeader, ui } from '../components/ui'
import { formatIsoDate } from '../shared/date'
import {
  ANNOUNCEMENTS, KIND_HEADING, KIND_ORDER, latestAnnouncementDate,
  lastSeenAnnouncement, markAnnouncementsSeen, splitItem,
} from '../shared/announcements'
import type { Announcement } from '../shared/announcements'

// What has changed in the system — one release at a time, picked from the list
// beside it (newest first, the newest open). Reading the page is what marks it
// read, so the dot on the menu goes out by itself.
export default function AnnouncementsPage() {
  // Read before the page marks itself read, so the newest can still be shown as new.
  const seen = lastSeenAnnouncement()
  const latest = latestAnnouncementDate()
  useEffect(() => { markAnnouncementsSeen() }, [])

  const { hash } = useLocation()
  const index = Math.max(0, ANNOUNCEMENTS.findIndex(a => `#v${a.version}` === decodeURIComponent(hash)))
  const a: Announcement | undefined = ANNOUNCEMENTS[index]
  const newer = ANNOUNCEMENTS[index - 1]
  const older = ANNOUNCEMENTS[index + 1]

  return (
    <div>
      <PageHeader icon={<Megaphone size={20} />} title="ประกาศ" />

      {!a ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-4 py-10 text-center text-sm text-stone-500">ยังไม่มีประกาศ</div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
          <nav aria-label="เวอร์ชัน" className={`${ui.card} !p-2 lg:sticky lg:top-6`}>
            <ol className="scroll-slim flex gap-1 overflow-x-auto lg:block lg:max-h-[calc(100vh-10rem)] lg:space-y-0.5 lg:overflow-y-auto">
              {ANNOUNCEMENTS.map((x, i) => {
                const on = i === index
                return (
                  <li key={x.version} className="shrink-0">
                    <Link
                      to={`#v${x.version}`}
                      aria-current={on ? 'page' : undefined}
                      className={`flex items-baseline justify-between gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${on ? 'bg-stone-100 font-semibold text-stone-900' : 'text-stone-600 hover:bg-stone-50 hover:text-stone-900'}`}
                    >
                      <span className="tabular-nums">v{x.version}</span>
                      <span className="hidden text-xs font-normal tabular-nums text-stone-400 lg:inline">{formatIsoDate(x.date)}</span>
                    </Link>
                  </li>
                )
              })}
            </ol>
          </nav>

          <section className={`${ui.card} !p-0`} aria-labelledby="release-title">
            <header className="border-b border-stone-100 px-6 py-5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-500">
                <span className="font-medium tabular-nums">v{a.version}</span>
                <span>{formatIsoDate(a.date)}</span>
                {a.date === latest && seen < latest && (
                  <span className="rounded-md bg-clay-600 px-1.5 py-0.5 text-[11px] font-medium text-white">ใหม่</span>
                )}
              </div>
              <h2 id="release-title" className="mt-1 text-lg font-semibold text-stone-900">{a.title}</h2>
              {a.note && (
                <p className="mt-3 flex items-start gap-2 rounded-lg bg-stone-50 px-3 py-2.5 text-sm text-stone-600">
                  <Info size={15} className="mt-0.5 shrink-0 text-stone-400" />{a.note}
                </p>
              )}
            </header>

            <div className="divide-y divide-stone-100">
              {KIND_ORDER.map(kind => {
                const items = a.items.filter(i => i.kind === kind)
                if (!items.length) return null
                return (
                  <div key={kind} className="px-6 py-5">
                    <h3 className="mb-3 text-xs font-semibold text-stone-500">{KIND_HEADING[kind]}</h3>
                    <ul className="space-y-3">
                      {items.map((item, i) => {
                        const { head, rest } = splitItem(item.text)
                        return (
                          <li key={i} className="text-sm">
                            <div className="flex flex-wrap items-center gap-x-2 font-medium text-stone-900">
                              {head}
                              {item.admin && <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[11px] font-normal text-stone-500">ผู้ดูแลระบบ</span>}
                            </div>
                            {rest && <p className="mt-0.5 text-stone-500">{rest}</p>}
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )
              })}
            </div>

            {(newer || older) && (
              <footer className="flex items-center justify-between gap-3 border-t border-stone-100 px-6 py-3 text-sm">
                {older
                  ? <Link to={`#v${older.version}`} className="inline-flex items-center gap-1 text-stone-500 hover:text-stone-900"><ChevronLeft size={16} /> v{older.version}</Link>
                  : <span />}
                {newer && <Link to={`#v${newer.version}`} className="inline-flex items-center gap-1 text-stone-500 hover:text-stone-900">v{newer.version} <ChevronRight size={16} /></Link>}
              </footer>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
