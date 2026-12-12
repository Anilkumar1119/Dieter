import { useEffect, useState, type FormEvent } from 'react'

export default function AdminRecover() {
  const [status, setStatus] = useState<'loading' | 'available' | 'closed' | 'done' | 'error'>('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    void fetch('/api/auth/admin/recover', { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error('Unable to check recovery.')
      const result: { status: 'available' | 'closed' } = await response.json()
      setStatus(result.status)
    }).catch(() => { if (!controller.signal.aborted) setStatus('error') })
    return () => controller.abort()
  }, [])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setError('')
    if (form.get('password') !== form.get('confirm')) { setError('Passwords do not match.'); return }
    setBusy(true)
    try {
      const response = await fetch('/api/auth/admin/recover', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: form.get('token'), phone: form.get('phone'), password: form.get('password') }),
      })
      const result: { error?: string } = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Recovery failed.')
      event.currentTarget.reset()
      setStatus('done')
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Recovery failed.') }
    finally { setBusy(false) }
  }
  const field = 'mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-950'
  return <main className="mx-auto flex min-h-screen max-w-2xl items-center px-5 py-10">
    <section className="w-full rounded-3xl border border-emerald-900/15 bg-white p-6 shadow-sm sm:p-10">
      <p className="mb-3 font-semibold text-emerald-800">Airfit</p>
      <h1 className="text-3xl font-semibold text-emerald-950">Set new admin login</h1>
      <p className="mt-3 text-slate-700">Enter your new mobile number, a new password, and the private recovery token from the project operator. The previous admin sessions will end.</p>
      {status === 'loading' && <p className="mt-4" role="status">Checking recovery availability…</p>}
      {status === 'closed' && <p className="mt-4" role="status">Recovery is closed. Ask the project operator to enable a new one-time recovery token.</p>}
      {status === 'error' && <p className="mt-4" role="alert">Unable to check recovery. Refresh the page.</p>}
      {status === 'done' && <p className="mt-4" role="status">Admin login updated. Use your new mobile number and password to sign in.</p>}
      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-red-900" role="alert">{error}</p>}
      {status === 'available' && <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-5">
        <label className="block font-medium">New admin mobile number<input className={field} name="phone" type="tel" autoComplete="username" placeholder="+91 98765 43210" required /></label>
        <label className="block font-medium">Private recovery token<input className={field} name="token" type="password" autoComplete="off" pattern="[0-9a-fA-F]{64}" required /></label>
        <label className="block font-medium">New password<input className={field} name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></label>
        <label className="block font-medium">Confirm password<input className={field} name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></label>
        <button className="rounded-xl bg-emerald-900 px-5 py-3 font-semibold text-white disabled:opacity-50" type="submit" disabled={busy}>{busy ? 'Updating…' : 'Set new admin login'}</button>
      </form>}
      <a href="/admin/login" className="mt-6 inline-block font-medium text-emerald-900 underline">Admin sign in</a>
    </section>
  </main>
}
