import { useRef, useState } from 'react'
import { currentMemberId, localId as uid } from '../data'
import type { Notice, Project } from '../data'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { useListState } from '../shared/storage'
import { Empty, Heading } from '../shared/ui/Content'
import { FormPanel, readFields } from '../shared/ui/FormFields'
import { More } from '../shared/ui/ListControls'

export function NoticeView({ project, selected, update, onOpen, returnTo }: { project: Project; selected?: string; returnTo?: string; update: (change: (value: Project) => Project) => boolean; onOpen: RouteLinkClick }) {
  const [editorOpen, setEditorOpen] = useListState('notice-editing-' + project.id + '/' + (selected ?? 'new'), false)
  const [draft, setDraft] = useListState<{ title?: string; detail?: string }>('notice-draft-' + project.id + '/' + (selected ?? 'new'), {})
  const [saveError, setSaveError] = useState('')
  const newNoticeId = useRef<string | undefined>(undefined)
  const editorTrigger = useRef<HTMLButtonElement>(null)

  function openEditor(value: Notice | 'new', trigger: HTMLButtonElement) {
    editorTrigger.current = trigger
    if (value === 'new') newNoticeId.current = uid()
    setSaveError('')
    setEditorOpen(true)
  }

  function closeEditor() {
    setEditorOpen(false)
    editorTrigger.current?.focus()
  }

  const [noticeLimit, setNoticeLimit] = useListState('notices-' + project.id, 10)
  const notices = [...project.notices].sort((a, b) => Number(b.pinned) - Number(a.pinned))
  const selectedNotice = notices.find(notice => notice.id === selected)
  const editor = editorOpen && project.leader_id === currentMemberId ? (selected ? selectedNotice : 'new') : undefined
  const shown = notices.slice(0, noticeLimit)
  const nextNotice = notices[noticeLimit]
  const isLeader = project.leader_id === currentMemberId
  const listUrl = projectUrl(project, 'notices')
  return <>
    {selected ? <a className="task-back" href={returnTo ?? listUrl}>{returnTo === '#home' ? '← 홈' : returnTo?.endsWith('/overview') ? '← 프로젝트 개요' : '← 공지 목록'}</a> : <Heading title="공지">{isLeader && <button ref={editorTrigger} className="primary" onClick={event => openEditor('new', event.currentTarget)}>공지 작성</button>}</Heading>}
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
        const notice = { ...(editor === 'new' ? { id: (newNoticeId.current ??= uid()), created_at: new Date().toISOString() } : editor), title: field('title'), detail: field('detail') }
        if (!update(value => {
          if (value.leader_id !== currentMemberId) return value
          if (editor === 'new' && value.notices.some(item => item.id === notice.id)) return value
          return { ...value, notices: editor === 'new' ? [notice, ...value.notices] : value.notices.map(item => item.id === notice.id ? notice : item) }
        })) {
          setSaveError('공지를 저장하지 못했습니다. 초안은 유지됩니다.')
          return
        }
        setDraft({})
        closeEditor()
      }}>
        <p className="muted">작성 중인 내용은 이 탭의 초안으로 유지됩니다.</p>
        <label>제목<input name="title" autoFocus required pattern=".*\S.*" title="공백 외의 내용을 입력하세요." defaultValue={draft.title ?? (editor === 'new' ? '' : editor.title)} /></label>
        <label>내용<textarea name="detail" required onInput={event => event.currentTarget.setCustomValidity('')} defaultValue={draft.detail ?? (editor === 'new' ? '' : editor.detail)} /></label>
        <p className="status-feedback is-error" role="status">{saveError}</p>
        <div className="actions form-footer"><button className="primary">저장</button></div>
      </form>
    </FormPanel>}
    {selected ? selectedNotice ? <article className="notice notice-detail">
      <h2>{selectedNotice.title}</h2>
      <p>{selectedNotice.detail}</p>
      {isLeader && <div className="actions">
        <button ref={editorTrigger} onClick={event => openEditor(selectedNotice, event.currentTarget)}>수정</button>
        <button onClick={() => {
          if (!window.confirm('이 공지를 삭제할까요?')) return
          if (!update(value => value.leader_id === currentMemberId ? { ...value, notices: value.notices.filter(item => item.id !== selectedNotice.id) } : value)) return
          setDraft({})
          setEditorOpen(false)
          location.hash = returnTo ?? listUrl
        }}>삭제</button>
      </div>}
    </article> : <Empty>공지를 찾을 수 없어요.</Empty> : <>
      {!notices.length && <Empty>등록된 공지가 없어요.</Empty>}
      {shown.map(notice => <a className="summary-row" id={'notice-row-' + notice.id} key={notice.id}
        href={projectUrl(project, 'notices/' + notice.id)} onClick={onOpen}>
        {notice.pinned && <small className="accent">고정</small>}
        <strong className="text-preview">{notice.title}</strong>
        <small className="text-preview">{notice.detail}</small>
      </a>)}
      {notices.length > 10 && <More shown={shown.length} total={notices.length} label="공지" nextId={nextNotice && 'notice-row-' + nextNotice.id} onMore={() => setNoticeLimit(limit => limit + 10)} />}
    </>}
  </>
}
