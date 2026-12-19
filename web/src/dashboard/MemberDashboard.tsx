import NotificationBell from './NotificationBell'
import { MemberPaymentProof } from './PaymentProof'
import { useState } from 'react'
import GoogleButton from '../GoogleButton'
import PasswordChange from './PasswordChange'
import { balance, Bills, dateLabel, Feedback, feeStatus, inr, PageFrame, panel, planTerm, Status, useResource, type Bill, type BillHistory, type Profile } from './shared'

export default function MemberDashboard({ onLogout, loggingOut, error, onGoogleCredential }: { onLogout: () => void; loggingOut: boolean; error: string; onGoogleCredential: (credential: string) => Promise<string> }) {
  const [billPage, setBillPage] = useState(1)
  const [googleNotice, setGoogleNotice] = useState('')
  const result = useResource<BillHistory & { profile: Profile | null; openBill: Bill | null; totalDuePaise: number; today: string }>('/member/dashboard?billPage=' + billPage, 0, true)
  const data = result.data
  const profile = data?.profile
  const membership = profile?.membership
  const open = data?.openBill
  return <PageFrame notificationBell={<NotificationBell role="member" />} title={profile ? profile.fullName : 'My membership'} label="Member dashboard" onLogout={onLogout} loggingOut={loggingOut}>
    <Feedback error={error || result.error} loading={result.loading} />
    {data && !profile && <p className={panel}>Your account is ready. Ask the gym to add your membership details.</p>}
    {data && profile && <div className="space-y-5">
      <section id="membership" className="membership-card">
        <div className="membership-card-pattern" aria-hidden="true" />
        <div className="membership-card-top"><span className="card-brand">AIRFIT / MEMBERSHIP</span>
          <span className="card-chip">{membership ? 'Membership' : 'No plan'}</span></div>
        <div className="membership-card-body">
          <p className="card-caption">Member</p><h2>{profile.fullName}</h2>
          <div className="membership-card-details">
            <div><p className="card-caption">Current plan</p><strong>{membership?.currentPlan.name ?? 'No plan assigned'}</strong>
              {membership && <small>{inr(membership.currentPlan.amountPaise)} · {planTerm(membership.currentPlan.intervalMonths)}</small>}</div>
            <div><p className="card-caption">Next renewal</p><strong>{membership?.nextBillingDate ? dateLabel(membership.nextBillingDate) : 'Unavailable'}</strong></div>
          </div>
        </div>
      </section>
      {membership?.pendingPlan && <p className="text-sm text-slate-700">{membership.pendingPlan.name} starts at the next renewal.</p>}
      <section className={panel}><p className="eyebrow">Payment summary</p>
        <h2 className="mt-1 text-lg font-semibold">Total amount due</h2>
        <p className="mt-2 text-3xl font-semibold text-emerald-950">{inr(data.totalDuePaise)}</p>
        <p className="mt-1 text-sm text-slate-700">Across all unpaid bills</p>
        {open ? <div className="mt-3 flex flex-wrap items-center gap-3"><Status>{feeStatus(open, data.today)}</Status>
          <span>{inr(balance(open))} · Due {dateLabel(open.dueDate)}</span></div>
          : <p className="mt-2 text-sm text-slate-700">{membership ? 'No open bills' : 'Unavailable'}</p>}
      </section>
      <section id="profile" className={panel}><h2 className="text-lg font-semibold">Profile</h2>
        <dl className="mt-3 grid gap-4 sm:grid-cols-3">
          <div><dt className="text-sm text-slate-700">Age</dt><dd>{profile.age}</dd></div>
          <div><dt className="text-sm text-slate-700">Mobile number</dt><dd>{profile.user.phone}</dd></div>
          <div className="min-w-0"><dt className="text-sm text-slate-700">Email</dt><dd className="break-all">{profile.email || 'No email added'}</dd></div>
        </dl>
      </section>
      <section className={panel}><h2 className="text-lg font-semibold">Google sign-in</h2>
        <p className="mt-2 text-sm text-slate-700">Connect the Google account with your registered email to use it next time.</p>
        <div className="mt-3"><GoogleButton linked onCredential={async (credential) => {
          setGoogleNotice(await onGoogleCredential(credential))
        }} /></div>
        {googleNotice && <p role="status" className="mt-2 text-sm text-emerald-900">{googleNotice}</p>}
      </section>
      <MemberPaymentProof bills={data.bills} />
      <div id="bills"><Bills history={data} today={data.today} onChange={setBillPage} role="member" /></div>
      <div id="settings"><PasswordChange member /></div>
    </div>}
  </PageFrame>
}
