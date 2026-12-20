import { useRef, useState } from 'react'
import { needsReceipt, NoticeReceipt } from './NoticeReceipt'
import { SmartText } from '../shared/ui/SmartText'
import { acknowledge, remind, deleteNotice, saveNotice } from '../api/notices'
import { ApiError, apiErrorMessage } from '../api/client'
import { useAuth } from '../app/AuthProvider'
import type { Project } from '../data'
import { formatDateTimeLabel } from '../shared/deadlines'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { useListState } from '../shared/storage'
import { Empty, Heading } from '../shared/ui/Content'
import { FormPanel, readFields } from '../shared/ui/FormFields'
import { More, SearchField, searchMatches } from '../shared/ui/ListControls'

type ActionError = { message: string; retryLabel: string; retry: () => void }
const noticeChanged = '공지 내용이 바뀌었어요. 새 내용을 읽고 다시 확인해 주세요.'

export function NoticeView({ project, selected, reload, onOpen, returnTo }: { project: Project; selected?: string; returnTo?: string; reload: () => Promise<void>; onOpen: RouteLinkClick }) {
  const memberId = useAuth().member?.id
  const [editorOpen, setEditorOpen] = useListState('notice-editing-' + memberId + '/' + project.id + '/' + (selected ?? 'new'), false)
  const [draft, setDraft] = useListState<{ title?: string; detail?: string; pinned?: boolean; requires_ack?: boolean }>('notice-draft-' + memberId + '/' + project.id + '/' + (selected ?? 'new'), {})
  const [saveError, setSaveError] = useState<ActionError>()
  const submitting = useRef(false)
  const [pending, setPending] = useState(false)
  const editorTrigger = useRef<HTMLButtonElement>(null)

  function openEditor(trigger: HTMLButtonElement) {
    editorTrigger.current = trigger
    setSaveError(undefined)
    setEditorOpen(true)
  }

  function closeEditor() {
    setEditorOpen(false)
    editorTrigger.current?.focus()
  }

  const listKey = memberId + '/' + project.id
  const [noticeLimit, setNoticeLimit] = useListState('notices-' + listKey, 10)
  const [search, setSearch] = useListState('notice-query-' + listKey, '')
  const [requiredOnly, setRequiredOnly] = useListState('notice-required-' + listKey, false)
  const [feedback, setFeedback] = useState<string | { noticeId: string; revision?: number }>('')
  const requiredCount = project.notices.filter(needsReceipt).length
  const filtering = requiredOnly && requiredCount > 0
  const notices = project.notices
    .filter(n => selected || !filtering || needsReceipt(n))
    .filter(n => selected || searchMatches(search, n.title, n.detail ?? ''))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
  const selectedNotice = notices.find(notice => notice.id === selected)
  const message = typeof feedback === 'string' ? feedback : selectedNotice?.id === feedback.noticeId && (
    selectedNotice.content_revision === feedback.revision ? '읽음 확인을 보냈어요.' : noticeChanged
  )
  const isLeader = Boolean(memberId && project.leader_id === memberId)
  const editor = editorOpen && isLeader ? (selected ? selectedNotice : 'new') : undefined
  const shown = notices.slice(0, noticeLimit)
  const nextNotice = notices[noticeLimit]
  const listUrl = projectUrl(project, 'notices')

  // The retry repeats the action that failed; when only the reload after a
  // successful save failed, it reloads without writing again.
  async function mutate(request: () => Promise<unknown>, retryLabel: string, afterSave?: () => void, preserveDraft = false) {
    if (submitting.current) return
    submitting.current = true
    setFeedback('')
    setPending(true)
    setSaveError(undefined)
    let saved = false
    try {
      await request()
      saved = true
      if (!preserveDraft) { setDraft({}); closeEditor() }
      await reload()
      afterSave?.()
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && error.code === 'NOTICE_CHANGED') {
        try {
          await reload()
          setFeedback(noticeChanged)
        } catch {
          setSaveError({
            message: '공지 내용이 바뀌었지만 새로 불러오지 못했어요.',
            retryLabel: '공지 다시 불러오기',
            retry: () => void mutate(async () => {}, '공지 다시 불러오기', undefined, true),
          })
        }
        return
      }
      setSaveError(saved ? {
        message: '변경을 저장했지만 공지를 새로 불러오지 못했어요.',
        retryLabel: '공지 다시 불러오기',
        retry: () => void mutate(async () => {}, '공지 다시 불러오기', afterSave, true),
      } : {
        message: apiErrorMessage(error),
        retryLabel,
        retry: () => void mutate(request, retryLabel, afterSave, preserveDraft),
      })
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  return <>
    {selected ? <a className="task-back" href={returnTo ?? listUrl}>{returnTo === '#home' ? '← 홈' : returnTo?.endsWith('/overview') ? '← 프로젝트 개요' : '← 공지 목록'}</a> : <Heading title="공지">{isLeader && <button ref={editorTrigger} className="primary" onClick={event => openEditor(event.currentTarget)}>공지 작성</button>}</Heading>}
    {!selected && project.notices.length > 0 && <>
      <SearchField label="공지 검색" placeholder="공지 제목이나 내용으로 찾기" value={search}
        onChange={value => { setSearch(value); setNoticeLimit(10) }} />
      {requiredCount > 0 && <button type="button" className="notice-ack-filter" aria-pressed={filtering}
        onClick={() => { setRequiredOnly(!filtering); setNoticeLimit(10) }}>
        읽음 확인이 필요한 공지만 보기 <strong>{requiredCount}건</strong>
      </button>}
      {search.trim() && <p className="muted" role="status">검색 결과 {notices.length}개</p>}
    </>}
    {message && <p role="status">{message}</p>}
    {editor && <FormPanel closeDisabled={pending} title={editor === 'new' ? '새 공지' : '공지 수정'} onClose={closeEditor}>
      <form className="edit-form" onChange={event => {
        const form = new FormData(event.currentTarget)
        setDraft({ title: String(form.get('title') ?? ''), detail: String(form.get('detail') ?? ''), pinned: form.has('pinned'), requires_ack: form.has('requires_ack') })
      }} onSubmit={event => {
        const field = readFields(event)
        if (!field('detail')) {
          const content = event.currentTarget.elements.namedItem('detail') as HTMLTextAreaElement
          content.setCustomValidity('본문을 입력해 주세요.')
          content.reportValidity()
          return
        }
        void mutate(
          () => saveNotice(project.id, { title: field('title'), detail: field('detail'), pinned: !!field('pinned'), requires_ack: !!field('requires_ack') }, editor === 'new' ? undefined : editor.id),
          '공지 다시 저장',
        )
      }}>
        <p className="muted">작성 중인 내용은 이 탭의 초안으로 유지돼요.</p>
        <label>제목<input name="title" autoFocus required pattern=".*\S.*" title="공백 외의 내용을 입력해 주세요." defaultValue={draft.title ?? (editor === 'new' ? '' : editor.title)} /></label>
        <label>내용<textarea name="detail" required onInput={event => event.currentTarget.setCustomValidity('')} defaultValue={draft.detail ?? (editor === 'new' ? '' : editor.detail)} /></label>
        <div className="notice-options">
          <label><input type="checkbox" name="pinned" defaultChecked={draft.pinned ?? (editor !== 'new' && editor.pinned)} />상단 고정</label>
          <label><input type="checkbox" name="requires_ack" defaultChecked={draft.requires_ack ?? (editor !== 'new' && editor.requires_ack)} />팀원 확인 필요</label>
        </div>
        <div className="actions form-footer"><button className="primary" disabled={pending}>{pending ? '저장 중…' : '저장'}</button></div>
      </form>
    </FormPanel>}
    {saveError && <p className="status-feedback is-error" role="alert">{saveError.message} <button type="button" disabled={pending} onClick={saveError.retry}>{saveError.retryLabel}</button></p>}
    {selected ? selectedNotice ? <article className="notice notice-detail">
      <h2>{selectedNotice.title}</h2>
      <NoticeMeta item={selectedNotice} />
      <p><SmartText text={selectedNotice.detail ?? ''} /></p>
      {!editor && needsReceipt(selectedNotice) && <div className="notice-action">
        <span>내용을 읽었다면 확인 버튼을 눌러 주세요.</span>
        <button disabled={pending} className="primary notice-confirm" onClick={() => void mutate(
          () => acknowledge(project.id, selectedNotice), '확인 다시 보내기',
          () => setFeedback({ noticeId: selectedNotice.id, revision: selectedNotice.content_revision }), true)}>읽음 확인 보내기</button>
      </div>}
      {isLeader && !editor && selectedNotice.requires_ack && <div className="actions">
        <button disabled={pending} onClick={() => void mutate(async () => {
          const { count } = await remind(project.id, selectedNotice.id)
          setFeedback(count ? `미확인 팀원 ${count}명에게 알림을 요청했어요.` : '모두 확인했어요.')
        }, '다시 알리기 다시 시도', undefined, true)}>미확인 팀원에게 다시 알리기</button>
      </div>}
      {isLeader && !editor && <div className="actions">
        <button ref={editorTrigger} onClick={event => openEditor(event.currentTarget)}>수정</button>
        <button disabled={pending} onClick={() => {
          if (!window.confirm(`‘${selectedNotice.title}’ 공지를 삭제할까요?\n삭제하면 팀원 모두에게 보이지 않게 돼요. 삭제한 공지는 화면에서 되돌릴 수 없어요.`)) return
          void mutate(() => deleteNotice(project.id, selectedNotice.id), '삭제 다시 시도', () => { location.hash = returnTo ?? listUrl })
        }}>삭제</button>
      </div>}
    </article> : <Empty action={<a href={listUrl}>공지 목록으로 가기</a>}>공지를 찾을 수 없어요.</Empty> : <>
      {!notices.length && (search.trim()
        ? <Empty action={<button type="button" onClick={() => setSearch('')}>검색 지우기</button>}>검색 결과가 없어요.</Empty>
        : <Empty action={isLeader
          ? <button type="button" className="primary" onClick={event => openEditor(event.currentTarget)}>공지 작성</button>
          : undefined}>
          등록된 공지가 없어요. {isLeader ? '첫 공지를 작성해 보세요.' : '새 공지가 올라오면 여기에 표시돼요.'}
        </Empty>)}
      {shown.map(notice => <a className="summary-row" id={'notice-row-' + notice.id} key={notice.id}
        href={projectUrl(project, 'notices/' + notice.id)} onClick={onOpen}>
        <NoticeMeta item={notice} />
        <strong className="text-preview">{notice.title}</strong>
        <small className="text-preview">{notice.detail}</small>
      </a>)}
      {notices.length > 10 && <More shown={shown.length} total={notices.length} label="공지" nextId={nextNotice && 'notice-row-' + nextNotice.id} onMore={() => setNoticeLimit(limit => limit + 10)} />}
    </>}
  </>
}
function NoticeMeta({ item }: { item: Project['notices'][number] }) {
  const changed = item.updated_at && item.updated_at !== item.created_at
  const time = item.updated_at || item.created_at
  return <span className="notice-meta">
    {item.pinned && <b>고정</b>}
    <NoticeReceipt item={item} />
    {time && <time dateTime={time}>{formatDateTimeLabel(time)}{changed && ' 수정'}</time>}
  </span>
}
