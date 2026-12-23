import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom'
import { setNavAction } from './shared/navAction'
import './index.css'
import { AuthProvider } from './auth/AuthProvider'
import { RequireAuth } from './auth/RequireAuth'
import { RequireAdmin } from './auth/RequireAdmin'
import Layout from './components/Layout'
import DialogHost from './components/dialog/DialogHost'
import EnvBanner from './components/EnvBanner'
import LoginPage from './pages/LoginPage'
import ChangePasswordPage from './pages/ChangePasswordPage'
import ProfilePage from './pages/ProfilePage'
import DashboardPage from './pages/employee/DashboardPage'
import GroupPage from './pages/GroupPage'
import FormPage from './pages/employee/FormPage'
import SubmissionPreviewPage from './pages/SubmissionPreviewPage'
import HistoryPage from './pages/employee/HistoryPage'
import EmployeeListPage from './pages/admin/EmployeeListPage'
import AddEmployeePage from './pages/admin/AddEmployeePage'
import EditEmployeePage from './pages/admin/EditEmployeePage'
import EmployeeDetailPage from './pages/admin/EmployeeDetailPage'
import ImportCsvPage from './pages/admin/ImportCsvPage'
import PrintHistoryPage from './pages/admin/PrintHistoryPage'
import FormSettingsPage from './pages/admin/FormSettingsPage'
import SignInboxPage from './pages/SignInboxPage'
import SettingsPage from './pages/admin/SettingsPage'
import ManualPage from './pages/ManualPage'
import AnnouncementsPage from './pages/AnnouncementsPage'
import SupportInboxPage from './pages/admin/SupportInboxPage'

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    path: '/', element: <RequireAuth><Layout /></RequireAuth>,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'group/:groupId', element: <GroupPage /> },
      { path: 'form/:formType/edit', element: <RequireAdmin><FormSettingsPage /></RequireAdmin> },
      { path: 'form/:formType', element: <FormPage /> },
      { path: 'submission/:id', element: <FormPage /> },
      { path: 'submission/:id/preview', element: <SubmissionPreviewPage /> },
      { path: 'history', element: <HistoryPage /> },
      { path: 'sign', element: <SignInboxPage /> },
      { path: 'profile', element: <ProfilePage /> },
      { path: 'manual', element: <ManualPage /> },
      { path: 'announcements', element: <AnnouncementsPage /> },
      { path: 'change-password', element: <ChangePasswordPage /> },
      { path: 'admin/employees', element: <RequireAdmin><EmployeeListPage /></RequireAdmin> },
      { path: 'admin/employees/new', element: <RequireAdmin><AddEmployeePage /></RequireAdmin> },
      { path: 'admin/employees/:uid', element: <RequireAdmin><EmployeeDetailPage /></RequireAdmin> },
      { path: 'admin/employees/:uid/edit', element: <RequireAdmin><EditEmployeePage /></RequireAdmin> },
      { path: 'admin/import', element: <RequireAdmin><ImportCsvPage /></RequireAdmin> },
      { path: 'admin/prints', element: <RequireAdmin><PrintHistoryPage /></RequireAdmin> },
      { path: 'admin/settings', element: <RequireAdmin><SettingsPage /></RequireAdmin> },
      // The two settings pages are tabs of ตั้งค่า now; old links still land on them.
      { path: 'admin/access-groups', element: <Navigate to="/admin/settings?tab=access" replace /> },
      { path: 'admin/field-options', element: <Navigate to="/admin/settings?tab=fields" replace /> },
      { path: 'admin/support', element: <RequireAdmin><SupportInboxPage /></RequireAdmin> },
      { path: 'admin/form-settings', element: <RequireAdmin><FormSettingsPage /></RequireAdmin> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

// Tell the lists how each page was reached, so one reached by going BACK puts
// itself back as it was left — its page, filters and place on the screen — and
// one reached from the menu starts clean (shared/navAction, rememberedView).
setNavAction(router.state.historyAction)
router.subscribe(state => setNavAction(state.historyAction))

// Scrolling while a number field is focused would silently change its value
// (e.g. an amount). Drop focus on wheel so the page scrolls instead.
document.addEventListener('wheel', () => {
  const el = document.activeElement
  if (el instanceof HTMLInputElement && el.type === 'number') el.blur()
}, { passive: true })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider><RouterProvider router={router} /><DialogHost /><EnvBanner /></AuthProvider>
  </StrictMode>,
)
