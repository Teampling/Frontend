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

export function PublicGuide({ showExample = true }: { showExample?: boolean }) {
  const contact = useContactEmail()
  return <div className="public-guide">
    <details onToggle={event => { if (event.currentTarget.open) void contact.load() }}>
      <summary>개인정보 처리 안내 · 문의 및 삭제 요청</summary>
      <p>이메일은 가입·로그인과 초대에, 이름과 내 정보는 팀원 식별에 사용해요. 비밀번호는 원래 내용을 알 수 없는 형태로 바꿔 저장해요.</p>
      <p>계정과 협업 기록은 별도로 관리돼요. 팀에서 나가도 작성한 자료와 대화가 자동 삭제되지 않아요. 프로젝트 삭제 후에도 복구용 데이터와 백업이 남을 수 있어요.</p>
      <p>계정 삭제(탈퇴), 개인정보 열람·정정이나 보관 기간 문의는 가입 이메일로 보내 주세요. 본인 확인 후 처리 범위와 백업 반영 일정을 안내받을 수 있어요. 비밀번호와 인증 코드는 보내지 마세요.</p>
      <ContactStatus {...contact} />
    </details>
    {showExample && <details><summary>진행 예시 보기</summary>
      <p>실제 프로젝트가 아닌 예시예요.</p>
      <p>신규 서비스 기획팀 · 오늘 23:59까지 제출</p>
      <ul><li>보고서 3번째 수정본 · 검토 승인됨</li><li>발표 자료 2번째 수정본 · 그래프 단위 수정 중</li><li>영상 링크 · 다른 팀원의 접근 확인 필요</li></ul>
      <strong>제출 전 점검 중</strong><p>승인한 파일과 지금 제출할 파일을 대조해요. 외부 제출처 업로드는 담당자가 직접 진행해요.</p>
    </details>}
  </div>
}
