import { useCallback, useEffect, useRef, useState } from 'react'
import { Brand, Icon } from '../shared/ui/Icon'
import { ContactStatus, contactMailto, useContactEmail, type ContactLookup } from './PublicGuide'

function FooterContact({ contact, onUnavailable }: { contact: ContactLookup; onUnavailable: () => void }) {
  const { email, state, load } = contact
  const [opening, setOpening] = useState(false)
  const control = useRef<HTMLAnchorElement | HTMLButtonElement | null>(null)
  const restoreFocus = useRef(false)
  useEffect(() => {
    if (!email || !restoreFocus.current) return
    restoreFocus.current = false
    control.current?.focus()
  }, [email])
  useEffect(() => {
    if (!opening || state === 'loading' || state === 'idle') return
    setOpening(false)
    if (email) window.location.href = contactMailto(email, '팀플링 문의')
    else if (state === 'empty' || state === 'failed') onUnavailable()
  }, [opening, email, state, onUnavailable])
  if (email) return <a ref={node => { control.current = node }} className="workspace-footer-link"
    href={contactMailto(email, '팀플링 문의')} onPointerEnter={() => void load()}>문의하기</a>
  return <button ref={node => { control.current = node }} type="button" className="workspace-footer-link"
    aria-busy={opening && state === 'loading' || undefined}
    onPointerEnter={() => void load()} onFocus={() => { restoreFocus.current = true; void load() }}
    onBlur={() => { restoreFocus.current = false }} onClick={() => {
      if (state === 'empty' || state === 'failed') { onUnavailable(); return }
      setOpening(true)
      void load()
    }}>{opening && state === 'loading' ? '문의처 확인 중…' : '문의하기'}</button>
}

export function WorkspaceFooter({ onTop }: { onTop: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const contact = useContactEmail()
  const { load } = contact
  const openPrivacy = useCallback(() => {
    void load()
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [load])
  return <footer className="workspace-footer">
    <div className="workspace-footer-top">
      <div className="workspace-footer-brand">
        <Brand />
        <p>함께 만드는 팀 프로젝트 공간</p>
      </div>
      <nav className="workspace-footer-links" aria-label="도움말">
        <button type="button" className="workspace-footer-link" data-open-privacy onClick={openPrivacy}>개인정보 처리 안내</button>
        <FooterContact contact={contact} onUnavailable={openPrivacy} />
        <button type="button" className="workspace-footer-link" onClick={onTop}>맨 위로<Icon name="up" size={15} /></button>
      </nav>
    </div>
    <div className="workspace-footer-meta">
      <span>© 2026 Teampling</span>
    </div>
    <dialog ref={dialog} className="privacy-dialog" aria-labelledby="privacy-dialog-title"
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
      <div className="privacy-dialog-head">
        <h2 id="privacy-dialog-title">개인정보 처리 안내</h2>
        <button type="button" className="privacy-dialog-close" aria-label="닫기" onClick={() => dialog.current?.close()}>
          <Icon name="close" size={18} />
        </button>
      </div>
      <div className="privacy-dialog-body">
        <p>이메일은 가입·로그인과 초대에, 이름과 내 정보는 팀원 식별에 사용해요. 비밀번호는 원래 내용을 알 수 없는 형태로 바꿔 저장해요.</p>
        <p>계정과 협업 기록은 별도로 관리돼요. 팀에서 나가도 작성한 자료와 대화가 자동 삭제되지 않아요. 프로젝트 삭제 후에도 복구용 데이터와 백업이 남을 수 있어요.</p>
        <section className="privacy-dialog-section">
          <h3>문의 및 삭제 요청</h3>
          <p>내 정보 → 설정에서 회원 탈퇴를 할 수 있어요. 탈퇴하면 계정이 비활성화돼요. 개인정보가 즉시 모두 삭제되는 것은 아니며, 협업 기록과 백업이 남을 수 있어요.</p>
          <p>개인정보 열람·정정·삭제 요청이나 보관 기간 문의는 가입 이메일로 보내 주세요. 비밀번호와 인증 코드는 보내지 마세요.</p>
          <div className="privacy-dialog-contact"><ContactStatus {...contact} /></div>
        </section>
      </div>
    </dialog>
  </footer>
}
