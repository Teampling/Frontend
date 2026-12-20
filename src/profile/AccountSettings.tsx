import { useRef, useState } from 'react'
import type { AccountSettings as Settings } from '../api/account'
import { ApiError } from '../api/client'
import { useAuth } from '../app/AuthProvider'
import { useNotificationSettings } from '../notifications/useNotificationSettings'
import { notificationCategories } from '../notifications/presentation'
import { Withdrawal } from './Withdrawal'

export function AccountSettings({ onDirty, onWithdrawn }: { onDirty: (dirty: boolean) => void; onWithdrawn?: () => void }) {
  const { member } = useAuth()
  const { current, failed, reload, save, legacy } = useNotificationSettings(member?.id)
  const [draft, setDraft] = useState<Settings>()
  const busy = useRef(false)
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<'saved' | 'error' | 'conflict'>()
  const conflict = result === 'conflict' || (draft && draft.version !== current?.version)
  function edit(value: Settings) {
    const dirty = current?.unread_only !== value.unread_only || notificationCategories.some(({ id }) =>
      current.hidden_categories.includes(id) !== value.hidden_categories.includes(id))
    setDraft(dirty ? value : undefined)
    onDirty(dirty)
    setResult(undefined)
  }
  async function submit(retryRead: boolean) {
    if (busy.current || (!retryRead && (conflict || (!draft && !legacy)))) return
    busy.current = true
    setPending(true)
    try {
      if (retryRead) {
        if (!await reload()) return
      } else if (value) await save(value)
      setResult(retryRead ? undefined : 'saved')
      setDraft(undefined)
      onDirty(false)
    } catch (error) {
      setResult(error instanceof ApiError && error.status === 409 ? 'conflict' : 'error')
    } finally {
      busy.current = false
      setPending(false)
    }
  }
  const value = draft ?? current
  return <div className="account-settings">
    <section aria-labelledby="notifications-title">
      <h2 id="notifications-title">알림 설정</h2>
      <p className="muted">모든 기기의 알림 목록에 적용돼요. 숨겨도 알림은 계속 도착하고 안 읽은 개수에 포함돼요. ‘모두 읽음’은 숨긴 알림도 읽음 처리해요.</p>
      {legacy && <p>이 기기에서 숨긴 종류를 불러왔어요. 계정에 적용하려면 설정을 저장해 주세요.</p>}
      {value && <form onSubmit={event => { event.preventDefault(); void submit(false) }}>
        <fieldset disabled={pending || conflict}>
          <legend>목록에 표시할 알림</legend>
          {notificationCategories.map(({ id, label }) => <label key={id}>
            <input type="checkbox" name="category" value={id} checked={!value.hidden_categories.includes(id)}
              onChange={event => edit({ ...value, hidden_categories: event.target.checked
                ? value.hidden_categories.filter(item => item !== id) : [...value.hidden_categories, id] })} />{label}
          </label>)}
        </fieldset>
        <label><input type="checkbox" name="unread_only" checked={value.unread_only} disabled={pending || conflict}
          onChange={event => edit({ ...value, unread_only: event.target.checked })} />열 때 안 읽은 알림만 보기</label>
        <button className="primary" disabled={(!draft && !legacy) || pending || conflict}>{pending && !conflict ? '저장 중' : '설정 저장'}</button>
      </form>}
      {(failed || conflict) ? <div role="alert" className="status-feedback is-error">
        {failed ? '알림 설정을 불러오지 못했어요.' : '다른 곳에서 설정이 변경됐어요.'}
        {draft && ' 다시 불러오면 저장하지 않은 변경 사항을 버려요.'}
        <button type="button" disabled={pending} onClick={() => void submit(true)}>설정 다시 불러오기</button>
      </div> : result === 'error' ? <p role="alert" className="status-feedback is-error">저장을 확인하지 못했어요. 연결을 확인하고 설정을 다시 저장해 주세요.</p>
        : <p role="status">{!value ? '알림 설정을 불러오는 중이에요.' : result === 'saved' && '알림 설정을 저장했어요.'}</p>}
    </section>
    <Withdrawal disabled={pending} onWithdrawn={onWithdrawn} />
  </div>
}
