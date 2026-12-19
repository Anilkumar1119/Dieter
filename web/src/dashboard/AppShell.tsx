import type { ReactNode } from 'react'

export function AirfitMark() {
  return <svg viewBox="0 0 40 40" aria-hidden="true" className="airfit-mark">
    <path d="M5 29 16 10h7L12 29H5Zm13 0 8-14h7L25 29h-7Z" fill="currentColor" />
    <path d="M12 24h20l-3 5H9l3-5Z" fill="currentColor" />
  </svg>
}

export function UiIcon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    Overview: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
    Members: <><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5"/></>,
    'Fee plans': <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18m-14 5h4"/></>,
    Payments: <><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8m-8 4h8m-8 4h5"/></>,
    Activity: <path d="M2 12h5l3-8 4 16 3-8h5"/>,
    Membership: <><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="8" cy="11" r="2"/><path d="M5 16c1-3 5-3 6 0m3-6h4m-4 4h4"/></>,
    Bills: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6m-6 4h6"/></>,
    Profile: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
    Settings: <><circle cx="12" cy="12" r="4"/><path d="m10 3-1 3-3 1-2 3 2 3v4l4 1 2 3 3-2 4-1 1-4 2-3-3-3-1-3-4-1Z"/></>,
  }
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name] ?? paths.Overview}</svg>
}

export function MemberNavigation() {
  return <nav aria-label="Member sections" className="shell-nav">
    {(['Membership', 'Bills', 'Profile', 'Settings'] as const).map((item) =>
      <a key={item} href={'#' + item.toLowerCase()}><UiIcon name={item} />{item === 'Bills' ? 'Bills & receipts' : item}</a>)}
  </nav>
}

export function AppShell({ title, label, children, navigation, onLogout, loggingOut, notificationBell }: {
  title: string; label: string; children: ReactNode; navigation?: ReactNode; notificationBell?: ReactNode; onLogout: () => void; loggingOut: boolean
}) {
  const admin = label === 'Admin dashboard'
  return <div className="app-shell">
    <aside className="app-sidebar">
      <div className="brand-lockup"><AirfitMark /><span>Airfit<span className="brand-dot">.</span></span></div>
      <p className="sidebar-caption">{admin ? 'MANAGEMENT' : 'MEMBER PORTAL'}</p>
      {navigation ?? <MemberNavigation />}
      <div className="sidebar-footer"><span className="sidebar-avatar">{admin ? 'A' : 'M'}</span>
        <div><strong>{admin ? 'Administrator' : 'Member account'}</strong><small>Airfit workspace</small></div></div>
    </aside>
    <div className="app-content">
      <header className="app-topbar">
        <div className="mobile-brand"><AirfitMark /><strong>Airfit.</strong></div>
        <p className="topbar-label">Workspace <span aria-hidden="true">/</span> <strong>{admin ? 'Admin' : 'Member'}</strong></p>
        <div className="topbar-actions">{notificationBell}
          <button type="button" className="signout-button" onClick={onLogout} disabled={loggingOut}>{loggingOut ? 'Signing out…' : 'Sign out'}</button>
        </div>
      </header>
      <main className="dashboard-main">
        <div className="dashboard-heading"><p className="eyebrow">{label}</p><h1>{title}</h1></div>
        {children}
      </main>
    </div>
  </div>
}
