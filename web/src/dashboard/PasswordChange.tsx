import { useState, type FormEvent } from 'react'
import { api, field, panel, primary } from './shared'

export default function PasswordChange({ member = false }: { member?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    setError(''); setMessage('')
    if (values.get('newPassword') !== values.get('confirm')) { setError('New passwords do not match.'); return }
    setBusy(true)
    try {
      const result = await api<{ message: string }>('/auth/password/change', 'POST', {
        currentPassword: values.get('currentPassword'), newPassword: values.get('newPassword'),
      })
      form.reset(); setMessage(result.message)
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Password change failed.') }
    finally { setBusy(false) }
  }
  return <details className={panel}><summary className="cursor-pointer font-semibold">Change password</summary>
    {error && <p role="alert" className="mt-3 text-red-800">{error}</p>}
    {message && <p role="status" className="mt-3 text-emerald-800">{message}</p>}
    <form onSubmit={(event) => void submit(event)} className="mt-4 grid gap-4 sm:grid-cols-2">
      <label>Current password<input name="currentPassword" type="password" autoComplete="current-password" required className={field} /></label>
      <label>New password<input name="newPassword" type="password" autoComplete="new-password" minLength={member ? 6 : 12} maxLength={72} required className={field} /></label>
      <label>Confirm new password<input name="confirm" type="password" autoComplete="new-password" minLength={member ? 6 : 12} maxLength={72} required className={field} /></label>
      <div className="sm:self-end"><button className={primary} disabled={busy}>{busy ? 'Updating…' : 'Change password'}</button></div>
    </form>
  </details>
}
