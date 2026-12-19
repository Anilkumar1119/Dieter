import { StrictMode, useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import AdminDashboard from './dashboard/AdminDashboard'
import AdminSetup from './AdminSetup'
import AdminRecover from './AdminRecover'
import MemberDashboard from './dashboard/MemberDashboard'
import GoogleButton from './GoogleButton'

type Account = { id: string; role: 'ADMIN' | 'MEMBER'; phone: string }
type Result = { account?: Account; message?: string; error?: string }

async function request(path: string, body?: unknown, signal?: AbortSignal): Promise<Result> {
  const timeout = AbortSignal.timeout(30_000)
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
  try {
    const response = await fetch('/api/auth' + path, {
      signal: requestSignal,
      ...(body === undefined ? {} : {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      }),
    })
    if (response.status === 204) return {}
    if (path === '/me' && response.status === 401) return {}
    const result: Result = await response.json()
    if (!response.ok) throw new Error(result.error ?? 'Please try again.')
    return result
  } catch (error) {
    if (signal?.aborted) throw error
    if (timeout.aborted) throw new Error('The server is taking too long. Refresh to check your session before trying again.')
    if (error instanceof TypeError) throw new Error('Could not connect to Airfit. Check your connection and try again.')
    throw error
  }
}

const adminSignIn = window.location.pathname === '/admin/login'
const fieldClass = 'mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-950'
const buttonClass = 'rounded-xl bg-emerald-900 px-5 py-3 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50'

function App() {
  const [account, setAccount] = useState<Account>()
  const [checking, setChecking] = useState(true)
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [mode, setMode] = useState<'login' | 'activate' | 'reset'>('login')
  const [codeSent, setCodeSent] = useState(false)
  const [retryAt, setRetryAt] = useState(0)
  const [clock, setClock] = useState(Date.now())
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const operation = new AbortController()
    request('/me', undefined, operation.signal)
      .then((result) => setAccount(result.account))
      .catch((failure: unknown) => {
        if (!operation.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not check your session.')
      })
      .finally(() => { if (!operation.signal.aborted) setChecking(false) })
    return () => operation.abort()
  }, [])

  async function run(action: () => Promise<void>) {
    setError('')
    setNotice('')
    setBusy(true)
    try { await action() }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Please try again.') }
    finally { setBusy(false) }
  }

  async function requestCode() {
    const result = await request(mode === 'activate' ? '/member/activation/request' : '/member/password-reset/request', { email })
    setNotice(result.message ?? '')
    setCodeSent(true)
    setRetryAt(Date.now() + 60_000)
    setClock(Date.now())
  }

  useEffect(() => {
    if (!retryAt) return
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [retryAt])
  const retrySeconds = Math.max(0, Math.ceil((retryAt - clock) / 1000))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void run(async () => {
      if (adminSignIn) {
        const result = await request('/admin/login', { phone: data.get('phone'), password: data.get('password') })
        setAccount(result.account)
      } else if (mode === 'login') {
        const result = await request('/member/mobile/login', { phone: data.get('phone'), password: data.get('password') })
        setAccount(result.account)
      } else if (codeSent) {
        if (data.get('password') !== data.get('confirmPassword')) throw new Error('Passwords do not match.')
        const result = await request(mode === 'activate' ? '/member/activation/complete' : '/member/password-reset/complete',
          { email, code: data.get('code'), password: data.get('password') })
        setAccount(result.account)
      } else await requestCode()
    })
  }

  if (account) {
    const dashboardProps = { loggingOut: busy, error, onLogout: () => void run(async () => {
      await request('/logout', {})
      setAccount(undefined)
    }) }
    return account.role === 'ADMIN' ? <AdminDashboard {...dashboardProps} /> : <MemberDashboard {...dashboardProps}
      onGoogleCredential={async (credential) => {
        const result = await request('/member/google/link', { credential })
        return result.message ?? 'Google account connected.'
      }} />
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl items-center px-5 py-10">
      <section className="w-full rounded-3xl border border-emerald-900/15 bg-white p-6 shadow-sm sm:p-10">
        <p className="mb-3 font-semibold text-emerald-800">Airfit</p>
        <h1 className="text-3xl font-semibold tracking-tight text-emerald-950 sm:text-4xl">
          {checking ? 'Checking your session' : adminSignIn ? 'Admin sign in' : mode === 'activate' ? 'Activate your membership' : mode === 'reset' ? 'Reset your password' : 'Member sign in'}
        </h1>
        {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-emerald-950">{notice}</p>}
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-900">{error}</p>}
        {!checking && (
          <>
            <form onSubmit={submit} className="mt-6 space-y-5">
              {adminSignIn ? <>
                <label className="block font-medium">Registered mobile number
                  <input className={fieldClass} name="phone" type="tel" autoComplete="username" placeholder="+91 98765 43210" required />
                </label>
                <label className="block font-medium">Password
                  <input className={fieldClass} name="password" type="password" autoComplete="current-password" maxLength={72} required />
                </label>
              </> : <>
                <p className="text-sm text-slate-700">{mode === 'login' ? 'Enter your registered mobile number and password.' : 'Enter the email address saved by your gym to receive a verification code.'}</p>
                {mode === 'login' ? <label className="block font-medium">Registered mobile number
                  <input className={fieldClass} name="phone" type="tel" autoComplete="username" placeholder="+91 98765 43210" required />
                </label> :
                <label className="block font-medium">Registered email address
                  <input className={fieldClass} value={email} onChange={(event) => {
                    setEmail(event.target.value)
                    setCodeSent(false)
                    setNotice('')
                    setError('')
                  }} name="email" type="email" autoComplete="email" maxLength={254} disabled={busy} required />
                </label>}
                {codeSent && mode !== 'login' && <label className="block font-medium">Email verification code
                  <input className={fieldClass} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />
                </label>}
                {(mode === 'login' || codeSent) && <label className="block font-medium">{mode === 'login' ? 'Password' : 'New password'}
                  <input className={fieldClass} name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'login' ? 1 : 6} maxLength={72} required />
                </label>}
                {mode !== 'login' && codeSent && <label className="block font-medium">Confirm new password
                  <input className={fieldClass} name="confirmPassword" type="password" autoComplete="new-password" minLength={6} maxLength={72} required />
                </label>}
              </>}
              <div className="flex flex-wrap items-center gap-4">
                <button className={buttonClass} type="submit" disabled={busy}>
                  {busy ? 'Please wait…' : adminSignIn || mode === 'login' ? 'Sign in' : codeSent ? 'Verify and set password' : 'Email me a code'}
                </button>
                {!adminSignIn && mode !== 'login' && codeSent && <button type="button" disabled={busy || retrySeconds > 0}
                  className="font-medium text-emerald-900 underline disabled:opacity-60" onClick={() => void run(requestCode)}>{retrySeconds > 0 ? `Resend in ${retrySeconds}s` : 'Send another code'}</button>}
              </div>
            </form>
            {!adminSignIn && mode === 'login' && <div className="mt-6 border-t border-slate-200 pt-6">
              <p className="mb-3 text-sm text-slate-700">Or use the Google account with your registered member email.</p>
              <GoogleButton onCredential={async (credential) => {
                const result = await request('/member/google/login', { credential })
                setAccount(result.account)
              }} />
            </div>}
            <nav aria-label="Account options" className="mt-7 flex flex-wrap gap-x-5 gap-y-3 text-emerald-900 underline">
              {adminSignIn ? <a href="/member/login">Member sign in</a> : <>
                {(['login', 'activate', 'reset'] as const).filter((item) => item !== mode).map((item) => <button key={item} type="button" onClick={() => { setMode(item); setCodeSent(false); setError(''); setNotice('') }}>
                  {item === 'login' ? 'Member sign in' : item === 'activate' ? 'Activate account' : 'Forgot password?'}</button>)}
                <a href="/admin/login">Admin sign in</a>
              </>}
            </nav>
          </>
        )}
      </section>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode>{window.location.pathname === '/admin/setup' ? <AdminSetup /> : window.location.pathname === '/admin/recover' ? <AdminRecover /> : <App />}</StrictMode>)
