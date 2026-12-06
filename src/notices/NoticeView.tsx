import { useRef, useState } from 'react'
import { deleteNotice, saveNotice } from '../api/notices'
import { useAuth } from '../app/AuthProvider'
import type { Project } from '../data'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { useListState } from '../shared/storage'
import { Empty, Heading } from '../shared/ui/Content'
import { FormPanel, readFields } from '../shared/ui/FormFields'
import { More } from '../shared/ui/ListControls'

export function NoticeView({ project, selected, reload, onOpen, returnTo }: { project: Project; selected?: string; returnTo?: string; reload: () => Promise<void>; onOpen: RouteLinkClick }) {
  const memberId = useAuth().member?.id
  const [editorOpen, setEditorOpen] = useListState('notice-editing-' + memberId + '/' + project.id + '/' + (selected ?? 'new'), false)
  const [draft, setDraft] = useListState<{ title?: string; detail?: string }>('notice-draft-' + memberId + '/' + project.id + '/' + (selected ?? 'new'), {})
  const [saveError, setSaveError] = useState('')
  const submitting = useRef(false)
  const [pending, setPending] = useState(false)
  const editorTrigger = useRef<HTMLButtonElement>(null)

  function openEditor(trigger: HTMLButtonElement) {
    editorTrigger.current = trigger
    setSaveError('')
    setEditorOpen(true)
  }

  function closeEditor() {
    setEditorOpen(false)
    editorTrigger.current?.focus()
  }

  const [noticeLimit, setNoticeLimit] = useListState('notices-' + project.id, 10)
  const notices = project.notices
  const selectedNotice = notices.find(notice => notice.id === selected)
  const isLeader = Boolean(memberId && project.leader_id === memberId)
  const editor = editorOpen && isLeader ? (selected ? selectedNotice : 'new') : undefined
  const shown = notices.slice(0, noticeLimit)
  const nextNotice = notices[noticeLimit]
  const listUrl = projectUrl(project, 'notices')
  async function mutate(request: () => Promise<unknown>, afterSave?: () => void) {
    if (submitting.current) return
    submitting.current = true
    setPending(true)
    setSaveError('')
    let saved = false
    try {
      await request()
      saved = true
      setDraft({})
      closeEditor()
      await reload()
      afterSave?.()
    } catch (error) {
      setSaveError(saved ? '변경을 저장했지만 공지를 새로 불러오지 못했습니다.' :
        error instanceof Error ? error.message : '공지를 저장하지 못했습니다.')
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  return <>
    {selected ? <a className="task-back" href={returnTo ?? listUrl}>{returnTo === '#home' ? '← 홈' : returnTo?.endsWith('/overview') ? '← 프로젝트 개요' : '← 공지 목록'}</a> : <Heading title="공지">{isLeader && <button ref={editorTrigger} className="primary" onClick={event => openEditor(event.currentTarget)}>공지 작성</button>}</Heading>}
    {editor && <FormPanel title={editor === 'new' ? '새 공지' : '공지 수정'} onClose={closeEditor}>
      <form className="edit-form" onChange={event => {
        const form = new FormData(event.currentTarget)
        setDraft({ title: String(form.get('title') ?? ''), detail: String(form.get('detail') ?? '') })
      }} onSubmit={event => {
        const field = readFields(event)
        if (!field('detail')) {
          const content = event.currentTarget.elements.namedItem('detail') as HTMLTextAreaElement
          content.setCustomValidity('본문을 입력하세요.')
          content.reportValidity()
          return
        }
        void mutate(
          () => saveNotice(project.id, { title: field('title'), detail: field('detail') }, editor === 'new' ? undefined : editor.id),
        )
      }}>
        <p className="muted">작성 중인 내용은 이 탭의 초안으로 유지됩니다.</p>
        <label>제목<input name="title" autoFocus required pattern=".*\S.*" title="공백 외의 내용을 입력하세요." defaultValue={draft.title ?? (editor === 'new' ? '' : editor.title)} /></label>
        <label>내용<textarea name="detail" required onInput={event => event.currentTarget.setCustomValidity('')} defaultValue={draft.detail ?? (editor === 'new' ? '' : editor.detail)} /></label>
        <div className="actions form-footer"><button className="primary" disabled={pending}>저장</button></div>
      </form>
    </FormPanel>}
    {saveError && <p className="status-feedback is-error" role="status">{saveError}</p>}
    {selected ? selectedNotice ? <article className="notice notice-detail">
      <h2>{selectedNotice.title}</h2>
      <p>{selectedNotice.detail}</p>
      {isLeader && <div className="actions">
        <button ref={editorTrigger} onClick={event => openEditor(event.currentTarget)}>수정</button>
        <button disabled={pending} onClick={() => {
          if (!window.confirm('이 공지를 삭제할까요?')) return
          void mutate(() => deleteNotice(project.id, selectedNotice.id), () => { location.hash = returnTo ?? listUrl })
        }}>삭제</button>
      </div>}
    </article> : <Empty>공지를 찾을 수 없어요.</Empty> : <>
      {!notices.length && <Empty>등록된 공지가 없어요.</Empty>}
      {shown.map(notice => <a className="summary-row" id={'notice-row-' + notice.id} key={notice.id}
        href={projectUrl(project, 'notices/' + notice.id)} onClick={onOpen}>
        <strong className="text-preview">{notice.title}</strong>
        <small className="text-preview">{notice.detail}</small>
      </a>)}
      {notices.length > 10 && <More shown={shown.length} total={notices.length} label="공지" nextId={nextNotice && 'notice-row-' + nextNotice.id} onMore={() => setNoticeLimit(limit => limit + 10)} />}
    </>}
  </>
}
