import type { RefObject } from 'react'
import { readFields } from '../shared/ui/FormFields'
import { sendOnEnter } from './actions'
import type { LiveConnection } from './useLiveSocket'

const connectionText: Record<Exclude<LiveConnection, 'ready'>, string> = {
  connecting: '채팅에 연결하는 중이에요. 연결되면 보낼 수 있어요.',
  reconnecting: '채팅 연결이 끊겨 자동으로 다시 연결하고 있어요. 연결되면 보낼 수 있어요.',
  unauthorized: '채팅 연결이 종료됐어요. 로그인 상태를 확인한 뒤 다시 연결해 주세요.',
  offline: '채팅에 연결할 수 없어요. 로그인 상태를 확인해 주세요.',
}

export function ChatComposer({ typing, connection, reconnect, draft, composing, updateDraft, stopTyping, sendMessage }: {
  typing: Record<string, string>; connection: LiveConnection; reconnect: () => void
  draft: string; composing: RefObject<boolean>; updateDraft: (text: string) => void
  stopTyping: () => void; sendMessage: (text: string) => void
}) {
  const names = Object.values(typing).filter(Boolean)
  return <>
    {names.length > 0 && <p className="muted text-preview" role="status">{names.join(', ')} 입력 중</p>}
    {connection !== 'ready' && <p role="status" className="muted chat-connection">
      {connectionText[connection]}
      {connection !== 'connecting' && <button type="button" onClick={reconnect}>지금 다시 연결</button>}
    </p>}
    <form className="composer" onSubmit={event => {
      const text = readFields(event)('content')
      if (composing.current || !text) return
      sendMessage(text)
    }}><textarea name="content" rows={2} value={draft} onChange={event => updateDraft(event.target.value)}
      onBlur={() => { composing.current = false; stopTyping() }}
      onCompositionStart={() => { composing.current = true }} onCompositionEnd={() => { composing.current = false }}
      onKeyDown={event => {
        if (composing.current || !sendOnEnter(event.nativeEvent)) return
        event.preventDefault()
        event.currentTarget.form?.requestSubmit()
      }}
      placeholder="메시지 입력 · Shift+Enter 줄바꿈" aria-label="메시지" required />
      <button className="primary" disabled={connection !== 'ready' || !draft.trim()}>보내기</button>
    </form>
  </>
}
