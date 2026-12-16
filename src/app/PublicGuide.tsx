import { useState } from 'react'
import { apiRequest } from '../api/client'

export function PublicGuide({ showExample = true }: { showExample?: boolean }) {
  const [email, setEmail] = useState<string | null>()
  const [loading, setLoading] = useState(false)
  async function contact() {
    if (loading || email) return
    setLoading(true)
    try { setEmail((await apiRequest<{ email: string | null }>('/public/contact')).email) }
    catch { setEmail(null) }
    finally { setLoading(false) }
  }
  return <div className="public-guide">
    <details onToggle={event => { if (event.currentTarget.open) void contact() }}>
      <summary>개인정보 처리 안내 · 문의 및 삭제 요청</summary>
      <p>이메일은 가입·로그인과 초대에, 이름과 프로필은 팀원 식별에 사용해요. 비밀번호는 해시로 저장해요.</p>
      <p>계정과 협업 기록은 별도로 관리돼요. 팀에서 나가도 작성한 자료와 대화가 자동 삭제되지 않아요. 프로젝트 삭제 후에도 복구용 데이터와 백업이 남을 수 있어요.</p>
      <p>계정 삭제(탈퇴), 개인정보 열람·정정이나 보관 기간 문의는 가입 이메일로 보내 주세요. 본인 확인 후 처리 범위와 백업 반영 일정을 안내받을 수 있어요. 비밀번호와 인증 코드는 보내지 마세요.</p>
      {loading ? <span role="status">연락처 확인 중…</span> : email
        ? <a href={`mailto:${email}?subject=${encodeURIComponent('팀플링 개인정보 문의')}`}>{email}</a>
        : <button type="button" onClick={() => void contact()}>연락처 다시 확인</button>}
    </details>
    {showExample && <details><summary>과제 예시 보기</summary>
      <p>마케팅원론 3조 · 오늘 23:59까지 제출</p>
      <ul><li>보고서 v3 · 승인 완료</li><li>발표 자료 v2 · 그래프 단위 수정 중</li><li>영상 링크 · 다른 팀원의 접근 확인 필요</li></ul>
      <strong>제출 전 점검 중</strong><p>승인한 파일과 지금 제출할 파일을 대조해요. 학교 제출은 담당자가 직접 진행해요.</p>
    </details>}
  </div>
}
