import type { ReactNode } from 'react'
import { AirfitMark } from './dashboard/AppShell'

export default function AuthLayout({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  return <main className={'auth-layout ' + (admin ? 'auth-admin' : 'auth-member')}>
    <aside className="auth-art" aria-label="Airfit">
      <div className="auth-brand"><AirfitMark /><span>AIRFIT</span></div>
    </aside>
    <div className="auth-form-area">
      <div className="auth-mobile-brand"><AirfitMark />AIRFIT</div>
      {children}
    </div>
  </main>
}
