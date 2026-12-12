import { useEffect, useRef, useState } from 'react'

type GoogleIdentity = {
  accounts: { id: {
    initialize: (settings: { client_id: string; nonce: string; callback: (response: { credential: string }) => void }) => void
    renderButton: (parent: HTMLElement, settings: { theme: string; size: string; text: string }) => void
  } }
}
declare global { interface Window { google?: GoogleIdentity } }

let googleScript: Promise<void> | undefined
function loadGoogle() {
  googleScript ??= new Promise<void>((resolve, reject) => {
    if (window.google) { resolve(); return }
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => { googleScript = undefined; script.remove(); reject(new Error('Google sign-in could not load.')) }
    document.head.append(script)
  })
  return googleScript
}

export default function GoogleButton({ onCredential, linked = false }: {
  onCredential: (credential: string) => Promise<void>; linked?: boolean
}) {
  const element = useRef<HTMLDivElement>(null)
  const callback = useRef(onCredential)
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState('')
  callback.current = onCredential

  useEffect(() => {
    let cancelled = false
    async function setup() {
      const response = await fetch('/api/auth/google/config')
      if (!response.ok) return
      const config: { clientId: string | null; nonce?: string } = await response.json()
      if (!config.clientId || !config.nonce) return
      await loadGoogle()
      if (cancelled || !element.current || !window.google) return
      element.current.replaceChildren()
      window.google.accounts.id.initialize({
        client_id: config.clientId, nonce: config.nonce,
        callback: ({ credential }) => {
          void callback.current(credential).catch((failure: unknown) => {
            setError(failure instanceof Error ? failure.message : 'Google sign-in failed.')
          }).finally(() => setRefresh((value) => value + 1))
        },
      })
      window.google.accounts.id.renderButton(element.current,
        { theme: 'outline', size: 'large', text: linked ? 'continue_with' : 'signin_with' })
    }
    void setup().catch(() => { if (!cancelled) setError('Google sign-in could not load. Please try again later.') })
    return () => { cancelled = true }
  }, [linked, refresh])

  return <div><div ref={element} aria-label={linked ? 'Connect Google account' : 'Sign in with Google'} />
    {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}</div>
}
