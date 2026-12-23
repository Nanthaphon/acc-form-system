import type { ReactNode } from 'react'
import { RotateCcw, Search } from 'lucide-react'
import type { FormSettings, FormGroup, UserProfile, SubmissionStatus } from '../types/schema'
import { statusMeta } from '../data/submissions'
import type { Filters } from '../shared/submissionFilter'
import { emptyFilters } from '../shared/submissionFilter'
import DateInput from './DateInput'
import FilterSelect from './FilterSelect'
import type { FilterOption } from './FilterSelect'
import { folderIn, folderPath } from '../shared/folders'
import { ui } from './ui'
import { formatMoney } from '../shared/money'

const STATUSES: SubmissionStatus[] = ['done', 'pending', 'returned', 'signed', 'void']

interface Props {
  value: Filters
  onChange: (f: Filters) => void
  forms: FormSettings[]
  groups?: FormGroup[]        // when provided, show a folder filter
  formGroup?: (formType: string) => string | undefined   // a form's folder, as the page reckons it
  employees?: UserProfile[]   // when provided, show an employee filter
  resultCount: number
  total?: number              // all there are, so a filtered count reads "12 จาก 110"
  amount?: number             // the money in what is shown (amountOf)
  extra?: ReactNode           // the page's own tools, at the end of the bar (the column picker)
  stacked?: boolean           // search and totals on one line, the filters on the line under it
}

export default function SubmissionFilterBar({ value, onChange, forms, groups, formGroup, employees, resultCount, total, amount, extra, stacked }: Props) {
  const cls = ui.inputSm
  const set = (patch: Partial<Filters>) => onChange({ ...value, ...patch })
  // Folder first, then the form. One list of every form with the folders as
  // small headings between them read as a tangle; now the folder is picked, and
  // the forms offered are the ones in it. Until then the form box is shut and
  // says why. (A bar with no folders to pick from keeps the single list.)
  const folderOf = (f: FormSettings) => formGroup?.(f.formType) ?? f.groupId
  const within = (f: FormSettings, folder: string) => (groups ? folderIn(groups, folderOf(f), folder) : folderOf(f) === folder)
  const folderFirst = !!groups && groups.length > 0
  // A form already picked keeps its box open (it was picked somewhere, and can be changed or cleared).
  const formsLocked = folderFirst && !value.groupId && !value.formType
  const formChoices = value.groupId ? forms.filter(f => within(f, value.groupId)) : forms
  const nameOf = (f: FormSettings) => f.name || f.title
  const folderName = (id?: string) => (groups ? folderPath(groups, id) : '') || undefined
  const folderRank = (f: FormSettings) => groups?.findIndex(g => g.id === folderOf(f)) ?? -1
  // A folder's forms are listed plainly. Only when they sit in more than one
  // folder — the folder picked has sub-folders — are they set under their own
  // folder's name, so two of the same name are still told apart by where they sit.
  const headed = new Set(formChoices.map(folderOf)).size > 1
  const formOptions: FilterOption[] = [...formChoices]
    .sort((a, b) => folderRank(a) - folderRank(b))
    .map(f => ({ value: f.formType, label: nameOf(f), group: headed ? folderName(folderOf(f)) : undefined }))
  const formSelect = (
    <FilterSelect
      className="w-[calc(50%-0.25rem)] sm:w-60"
      ariaLabel="ฟอร์ม"
      allLabel={folderFirst && value.groupId ? 'ทุกฟอร์มในโฟลเดอร์นี้' : 'ฟอร์มทั้งหมด'}
      options={formOptions}
      value={value.formType}
      onChange={v => set({ formType: v })}
      disabled={formsLocked}
      disabledLabel="เลือกโฟลเดอร์ก่อน"
    />
  )
  const folderOptions: FilterOption[] = (groups ?? []).map(g => ({
    value: g.id, label: g.name, indent: !!g.parentId && !!groups?.some(p => p.id === g.parentId),
  }))
  const statusOptions: FilterOption[] = STATUSES.map(st => ({ value: st, label: statusMeta(st).label }))
  const employeeOptions: FilterOption[] = (employees ?? []).map(p => ({ value: p.employeeId, label: `${p.firstName} ${p.lastName} · ${p.employeeId}` }))
  const dateOptions: FilterOption[] = [
    { value: 'today', label: 'วันนี้' },
    { value: 'thisMonth', label: 'เดือนนี้' },
    { value: 'lastMonth', label: 'เดือนที่แล้ว' },
    { value: 'thisYear', label: 'ปีนี้' },
    { value: 'custom', label: 'กำหนดเอง…' },
  ]
  // Nothing to clear while nothing is picked.
  const filtering = (Object.keys(emptyFilters) as (keyof Filters)[]).some(k => value[k] !== emptyFilters[k])
  // The form belongs to the folder it was picked in: another folder, or none at
  // all (ทุกโฟลเดอร์ shuts the form box again), leaves it behind.
  const pickFolder = (groupId: string) => {
    const keepForm = !!groupId && (!value.formType || forms.some(f => f.formType === value.formType && within(f, groupId)))
    set({ groupId, formType: keepForm ? value.formType : '' })
  }
  const search = (
        <div className={`relative w-full ${stacked ? "" : "sm:w-auto"}`}>
          <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
            className={`${cls} w-full pl-8 ${stacked ? "" : "sm:w-56"}`}
            placeholder="ค้นหา เลขที่ / ชื่อฟอร์ม"
            value={value.q}
            onChange={e => set({ q: e.target.value })}
          />
        </div>
  )
  const summary = (
        <div className="ml-auto flex items-center gap-3">
          <span className="whitespace-nowrap text-sm text-stone-500">
            <span className="font-medium text-stone-900">{resultCount}</span>
            {total !== undefined && total !== resultCount && <> จาก {total}</>} รายการ
            {amount !== undefined && <> · ยอดรวม <span className="font-semibold tabular-nums text-stone-900">{formatMoney(amount)}</span> บาท</>}
          </span>
          {extra}
        </div>
  )
  if (stacked) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-[14rem] flex-1">{search}</div>
          {summary}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
          {groups && groups.length > 0 && (
            <FilterSelect className="w-[calc(50%-0.25rem)] sm:w-44" ariaLabel="โฟลเดอร์" allLabel="ทุกโฟลเดอร์" options={folderOptions} value={value.groupId} onChange={pickFolder} />
          )}
          {formSelect}
          <FilterSelect className="w-[calc(50%-0.25rem)] sm:w-40" ariaLabel="สถานะ" allLabel="สถานะทั้งหมด" options={statusOptions} value={value.status} onChange={v => set({ status: v })} />
          {employees && (
            <FilterSelect className="w-[calc(50%-0.25rem)] sm:w-56" ariaLabel="พนักงาน" allLabel="พนักงานทั้งหมด" options={employeeOptions} searchable value={value.emp} onChange={v => set({ emp: v })} />
          )}
          {/* 'all' is how an unset date range is kept */}
          <FilterSelect className="w-[calc(50%-0.25rem)] sm:w-36" ariaLabel="ช่วงวันที่" allLabel="ทุกวันที่" options={dateOptions}
            value={value.datePreset === 'all' ? '' : value.datePreset} onChange={v => set({ datePreset: v || 'all' })} />
          {value.datePreset === 'custom' && (
            <div className="flex items-center gap-2">
              <DateInput className={`${cls} w-36`} value={value.fromD} onChange={v => set({ fromD: v })} />
              <span className="text-sm text-stone-400">ถึง</span>
              <DateInput className={`${cls} w-36`} value={value.toD} onChange={v => set({ toD: v })} />
            </div>
          )}
          {filtering && (
            <button type="button" onClick={() => onChange(emptyFilters)} className={ui.btnGhost}>
              <RotateCcw size={15} /> ล้างตัวกรอง
            </button>
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {search}
      {groups && groups.length > 0 && (
        <FilterSelect className="w-[calc(50%-0.25rem)] sm:w-44" ariaLabel="โฟลเดอร์" allLabel="ทุกโฟลเดอร์" options={folderOptions} value={value.groupId} onChange={pickFolder} />
      )}
      {formSelect}
      <FilterSelect className="w-[calc(50%-0.25rem)] sm:w-40" ariaLabel="สถานะ" allLabel="สถานะทั้งหมด" options={statusOptions} value={value.status} onChange={v => set({ status: v })} />
      {employees && (
        <FilterSelect className="w-[calc(50%-0.25rem)] sm:w-56" ariaLabel="พนักงาน" allLabel="พนักงานทั้งหมด" options={employeeOptions} searchable value={value.emp} onChange={v => set({ emp: v })} />
      )}
      {/* 'all' is how an unset date range is kept */}
      <FilterSelect className="w-[calc(50%-0.25rem)] sm:w-36" ariaLabel="ช่วงวันที่" allLabel="ทุกวันที่" options={dateOptions}
        value={value.datePreset === 'all' ? '' : value.datePreset} onChange={v => set({ datePreset: v || 'all' })} />
      {value.datePreset === 'custom' && (
        <div className="flex items-center gap-2">
          <DateInput className={`${cls} w-36`} value={value.fromD} onChange={v => set({ fromD: v })} />
          <span className="text-sm text-stone-400">ถึง</span>
          <DateInput className={`${cls} w-36`} value={value.toD} onChange={v => set({ toD: v })} />
        </div>
      )}
      {filtering && (
        <button type="button" onClick={() => onChange(emptyFilters)} className={ui.btnGhost}>
          <RotateCcw size={15} /> ล้างตัวกรอง
        </button>
      )}
      {summary}
    </div>
  )
}
