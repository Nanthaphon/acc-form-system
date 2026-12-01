import { Settings } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../components/ui'
import AccessGroupsPage from './AccessGroupsPage'
import FieldOptionsPage from './FieldOptionsPage'

const TABS = [
  { key: 'access', label: 'สิทธิ์เข้าถึงฟอร์ม' },
  { key: 'fields', label: 'Custom Field' },
] as const
type Tab = (typeof TABS)[number]['key']

// ตั้งค่า: the admin's settings in one menu, a tab each — who sees which form
// (access groups) and the choices offered when filling in employees (Custom
// Field). The tab is in the address (?tab=), so a link opens the right one.
export default function SettingsPage() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'fields' ? 'fields' : 'access'
  return (
    <div>
      <PageHeader icon={<Settings size={20} />} title="ตั้งค่า" />
      <div role="tablist" aria-label="ตั้งค่า" className="mb-5 flex w-fit rounded-lg bg-stone-100 p-0.5">
        {TABS.map(t => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key}
            onClick={() => setParams({ tab: t.key }, { replace: true })}
            className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${tab === t.key ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'}`}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'access' ? <AccessGroupsPage embedded /> : <FieldOptionsPage embedded />}
    </div>
  )
}
