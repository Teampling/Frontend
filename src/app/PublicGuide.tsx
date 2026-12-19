import { useCallback, useRef, useState } from 'react'
import { apiRequest } from '../api/client'

type ContactState = 'idle' | 'loading' | 'ready' | 'empty' | 'failed'

export type ContactLookup = ReturnType<typeof useContactEmail>

export function contactMailto(email: string, subject = '팀플링 문의') {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}`
}

export function useContactEmail() {
  const [email, setEmail] = useState<string | null>(null)
  const [state, setState] = useState<ContactState>('idle')
  const pending = useRef(false)
  const load = useCallback(async () => {
    if (pending.current || email) return
    pending.current = true
    setState('loading')
    try {
      const value = (await apiRequest<{ email: string | null }>('/public/contact')).email
      setEmail(value)
      setState(value ? 'ready' : 'empty')
    } catch { setState('failed') }
    finally { pending.current = false }
  }, [email])
  return { email, state, load }
}

export function ContactStatus({ email, state, load, subject = '팀플링 개인정보 문의' }: {
  email: string | null; state: ContactState; load: () => void; subject?: string
}) {
  if (state === 'loading') return <span role="status">연락처 확인 중…</span>
  if (email) return <a href={contactMailto(email, subject)}>{email}</a>
  if (state === 'empty') return <span role="status">문의 연락처가 아직 등록되지 않았어요.</span>
  if (state === 'failed') return <span role="alert">연락처를 불러오지 못했어요. <button type="button" onClick={load}>연락처 다시 불러오기</button></span>
  return <button type="button" onClick={load}>연락처 확인</button>
}
