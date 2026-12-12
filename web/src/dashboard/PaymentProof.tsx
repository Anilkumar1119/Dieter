import { useEffect, useState, type FormEvent } from 'react'
import QRCode from 'qrcode'
import { api, field, inr, panel, primary, secondary, type Bill } from './shared'

type Settings = { updatedAt?: string; payeeName: string; upiId: string; paymentPhone: string | null }
type Submission = { id: string; billId: string; amountPaise: number; reference: string; status: string; rejectionReason: string | null; createdAt: string }

export function MemberPaymentProof({ bills }: { bills: Bill[] }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [qr, setQr] = useState('')
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    void api<{ settings: Settings | null }>('/member/payment-settings').then((result) => setSettings(result.settings)).catch(() => setMessage('Payment details are unavailable. Contact the gym.'))
    void api<{ submissions: Submission[] }>('/member/payment-submissions').then((result) => setSubmissions(result.submissions)).catch(() => {})
  }, [])
  useEffect(() => {
    if (!settings) return
    // QR contains the destination only; members enter the exact amount in their payment app.
    void QRCode.toDataURL('upi://pay?pa=' + encodeURIComponent(settings.upiId) + '&pn=' + encodeURIComponent(settings.payeeName), { width: 240, margin: 2 })
      .then(setQr).catch(() => setQr(''))
  }, [settings])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const file = data.get('screenshot')
    setBusy(true);setMessage('')
    try {
      let screenshot: string | undefined
      if (file instanceof File && file.size) {
        if (file.size > 1024 * 1024 || !['image/png', 'image/jpeg'].includes(file.type)) throw new Error('Use a PNG or JPEG screenshot under 1 MB.')
        screenshot = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();reader.onload = () => resolve(String(reader.result));reader.onerror = () => reject(new Error('Could not read screenshot.'));reader.readAsDataURL(file)
        })
      }
      await api('/member/payment-submissions', 'POST', { billId: data.get('billId'), amountPaise: Math.round(Number(data.get('amount')) * 100), reference: data.get('reference'), screenshot })
      setSubmissions((await api<{ submissions: Submission[] }>('/member/payment-submissions')).submissions)
      setMessage('Proof submitted. Your bill stays due until the gym confirms the payment.');form.reset()
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not submit payment proof.') }
    finally { setBusy(false) }
  }
  const open = bills.filter((bill) => bill.status === 'OPEN')
  return <section className={panel}>
    <h2 className="text-lg font-semibold">Pay by UPI and submit proof</h2>
    {settings ? <div className="mt-3 grid gap-5 md:grid-cols-2">
      <div>{qr && <img src={qr} alt={'UPI QR code for ' + settings.payeeName} width={240} height={240} />}
        <p>Payee: <strong>{settings.payeeName}</strong></p><p>UPI ID: <strong>{settings.upiId}</strong></p>
        {settings.paymentPhone && <p>Payment mobile: {settings.paymentPhone}</p>}
        <p className="mt-2 text-sm text-slate-600">Check the payee in your UPI app before paying. The gym confirms the payment after checking its bank account.</p>
      </div>
      {open.length ? <form onSubmit={(event) => void submit(event)} className="space-y-3">
        <label className="block">Bill<select name="billId" className={field} required>{open.map((bill) => <option key={bill.id} value={bill.id}>{bill.planName} · {inr(bill.amountPaise - bill.payments.reduce((sum, payment) => sum + payment.amountPaise, 0))} due</option>)}</select></label>
        <label className="block">Amount paid in INR<input name="amount" className={field} type="number" step="0.01" min="0.01" required /></label>
        <label className="block">UPI transaction reference<input name="reference" className={field} minLength={6} maxLength={120} required /></label>
        <label className="block">Payment screenshot (optional, PNG/JPEG under 1 MB)<input name="screenshot" type="file" accept="image/png,image/jpeg" className={field} /></label>
        <button type="submit" className={primary} disabled={busy}>{busy ? 'Submitting…' : 'Submit payment proof'}</button>
      </form> : <p>No open bill on this page. Choose an unpaid bill to submit proof.</p>}
    </div> : <p className="mt-3">The gym has not configured its UPI payment details.</p>}
    {message && <p role="status" className="mt-3">{message}</p>}
    {submissions.length > 0 && <div className="mt-5"><h3 className="font-semibold">Submitted payments</h3><ul className="mt-2 space-y-2">{submissions.map((item) => <li key={item.id} className="rounded-lg bg-slate-50 p-2">{inr(item.amountPaise)} · {item.reference} · {item.status}{item.rejectionReason ? ' · ' + item.rejectionReason : ''}</li>)}</ul></div>}
  </section>
}

export function AdminPaymentReview({ onConfirmed }: { onConfirmed: () => void }) {
  type Proof = { id: string; amountPaise: number; reference: string; screenshotMime: string | null; member: { fullName: string; user: { phone: string } } }
  const [records, setRecords] = useState<Proof[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  function refresh() { void api<{ submissions: Proof[] }>('/admin/payment-submissions').then((result) => setRecords(result.submissions)).catch((error) => setMessage(String(error))) }
  useEffect(refresh, [])
  async function review(id: string, action: 'confirm' | 'reject') {
    if (action === 'confirm' && !window.confirm('Have you checked that this exact amount and reference reached the gym bank account?')) return
    const reason = action === 'reject' ? window.prompt('Reason for rejection (visible to member):') : null
    if (action === 'reject' && (!reason || reason.trim().length < 3)) return
    setBusy(true);setMessage('')
    try {
      await api('/admin/payment-submissions/' + id + '/' + action, 'POST', action === 'reject' ? { reason } : {})
      setMessage(action === 'confirm' ? 'Payment confirmed and dashboards updated.' : 'Proof rejected. The bill balance was not changed.')
      refresh();if (action === 'confirm') onConfirmed()
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Review failed.') }
    finally { setBusy(false) }
  }
  return <section className={panel}><h2 className="text-lg font-semibold">Payment proofs awaiting review</h2>
    <p className="mt-1 text-sm text-slate-600">Confirm only after checking the incoming payment in your bank or UPI app.</p>
    {message && <p role="status" className="mt-3">{message}</p>}
    {records.length ? <ul className="mt-4 space-y-3">{records.map((item) => <li key={item.id} className="rounded-xl border border-slate-200 p-3">
      <strong>{item.member.fullName}</strong> · {item.member.user.phone} · {inr(item.amountPaise)}<p>Reference: {item.reference}</p>
      {item.screenshotMime && <a className="text-emerald-900 underline" href={'/api/admin/payment-submissions/' + item.id + '/screenshot'}>View submitted screenshot</a>}
      <div className="mt-2 flex gap-2"><button type="button" className={primary} disabled={busy} onClick={() => void review(item.id, 'confirm')}>Confirm received</button>
        <button type="button" className={secondary} disabled={busy} onClick={() => void review(item.id, 'reject')}>Reject</button></div>
    </li>)}</ul> : <p className="mt-3 text-slate-700">No payment proofs awaiting review.</p>}
  </section>
}

export function AdminPaymentSettings() {
  const [current, setCurrent] = useState<Settings | null>(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  useEffect(() => { void api<{ settings: Settings | null }>('/admin/payment-settings').then((result) => setCurrent(result.settings)).catch(() => setError('Could not load payment details.')) }, [])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();const form = new FormData(event.currentTarget);setError('');setSaved(false)
    try { const result = await api<{ settings: Settings }>('/admin/payment-settings','PUT',{
      payeeName: form.get('payeeName'), upiId: form.get('upiId'), paymentPhone: form.get('paymentPhone'),
    });setCurrent(result.settings);setSaved(true) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save settings.') }
  }
  return <section className={panel}><h2 className="text-lg font-semibold">Gym UPI payment details</h2>
    <p className="mt-1 text-sm text-slate-600">Confirm the UPI ID receives money in the correct bank account before saving. Members see these details on their dashboard.</p>
    {error && <p role="alert">{error}</p>}{saved && <p role="status">Payment details saved.</p>}
    <form onSubmit={(event) => void submit(event)} className="mt-3 grid gap-3 sm:grid-cols-2" key={current?.updatedAt ?? 'new'}>
      <label>Payee name<input name="payeeName" className={field} required maxLength={120} defaultValue={current?.payeeName} /></label>
      <label>UPI ID<input name="upiId" className={field} required maxLength={120} defaultValue={current?.upiId} /></label>
      <label>Bank-linked payment mobile (optional)<input name="paymentPhone" className={field} placeholder="+91..." defaultValue={current?.paymentPhone ?? ''} /></label>
      <div className="self-end"><button type="submit" className={primary}>Save payment details</button></div>
    </form>
  </section>
}
