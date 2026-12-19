import type { ReactNode } from 'react'
import { AirfitMark } from './dashboard/AppShell'

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <main className="auth-layout">
    <aside className="auth-art" aria-label="Airfit">
      <div className="auth-brand"><AirfitMark /><span>Airfit.</span></div>
      <div className="auth-illustration" aria-hidden="true">
        <svg viewBox="0 0 420 290" fill="none">
          <g transform="translate(210 145) rotate(-25)">
            <rect x="-125" y="-12" width="250" height="24" rx="9" fill="#92deb0" />
            <rect x="-112" y="-62" width="32" height="124" rx="10" fill="#4aa879" stroke="#a2e8b9" strokeWidth="2" />
            <rect x="-137" y="-47" width="26" height="94" rx="8" fill="#28794e" stroke="#81cda0" strokeWidth="2" />
            <rect x="80" y="-62" width="32" height="124" rx="10" fill="#4aa879" stroke="#a2e8b9" strokeWidth="2" />
            <rect x="111" y="-47" width="26" height="94" rx="8" fill="#28794e" stroke="#81cda0" strokeWidth="2" />
          </g>
        </svg>
      </div>
      <div><p className="auth-kicker">GYM MANAGEMENT</p><h2>Your gym, in one place.</h2>
        <p className="auth-description">Manage memberships, track payments and keep your gym running smoothly.</p></div>
    </aside>
    <div className="auth-form-area"><div className="auth-mobile-brand"><AirfitMark />Airfit.</div>{children}</div>
  </main>
}
