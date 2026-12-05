import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { currentMemberId, localId as uid } from '../data'
import type { Project } from '../data'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import { useListState } from '../shared/storage'
import { Avatar } from '../shared/ui/Avatar'
import { Empty, Heading } from '../shared/ui/Content'
import { readFields } from '../shared/ui/FormFields'
import { chatTime, roomPeer, roomTitle } from './model'
import { RoomLinks } from './RoomLists'

const messagePositions = new Map<string, { limit: number; top: number; atBottom: boolean }>()

function saveMessagePosition(key: string, limit: number, list: HTMLDivElement) {
  const top = list.scrollTop
  const atBottom = list.scrollHeight - list.clientHeight - top <= 2
  messagePositions.set(key, { limit, top, atBottom })
}

export function ChatView({ project, roomId, update, photo, onRoomLink }: { project: Project; roomId?: string; photo: string; onRoomLink: RouteLinkClick; update: (change: (value: Project) => Project) => boolean }) {
  const room = project.rooms.find(item => item.id === roomId && (item.type === 'group' || item.type === 'direct'))
  const peers = projectMembers(project).filter(member => member.id !== currentMemberId)
  const [creating, setCreating] = useState(false)
  const messageKey = project.id + '/' + roomId
  const [draft, setDraft] = useListState('chat-draft-' + messageKey, '')
  const unsentMessage = useRef(draft)
  const composerInput = useRef<HTMLInputElement>(null)
  const [chatFeedback, setChatFeedback] = useState('')
  useEffect(() => {
    const viewport = window.visualViewport
    if (!roomId || !viewport) return
    function resize() {
      if (viewport) document.documentElement.style.setProperty('--chat-viewport-height', `${viewport.height}px`)
    }
    resize()
    viewport.addEventListener('resize', resize)
    return () => {
      viewport.removeEventListener('resize', resize)
      document.documentElement.style.removeProperty('--chat-viewport-height')
    }
  }, [roomId])
  const [history, setHistory] = useState<{ key: string; limit: number }>()
  const historyLimit = history?.key === messageKey ? history.limit : messagePositions.get(messageKey)?.limit ?? 24
  const previousMessageRoom = useRef('')
  const messageList = useRef<HTMLDivElement>(null)
  const scrollAnchor = useRef<{ height: number; top: number } | null>(null)
  const latestId = room?.messages.at(-1)?.id
  const historyLength = room?.messages.length ?? 0
  useLayoutEffect(() => {
    const list = messageList.current
    if (!list) return
    const anchor = scrollAnchor.current
    const saved = messagePositions.get(messageKey)
    const returning = previousMessageRoom.current !== messageKey
    list.scrollTop = anchor ? anchor.top + list.scrollHeight - anchor.height :
      returning && saved && !saved.atBottom ? saved.top : list.scrollHeight
    previousMessageRoom.current = messageKey
    saveMessagePosition(messageKey, historyLimit, list)
    scrollAnchor.current = null
  }, [messageKey, latestId, historyLimit])
  useEffect(() => {
    if (!roomId || !latestId || room?.last_read_message_id === latestId) return
    update(value => ({ ...value, rooms: value.rooms.map(item => item.id === roomId ? { ...item, last_read_message_id: latestId } : item) }))
  }, [latestId, roomId, room?.last_read_message_id, update])

  return <>
    <a className="task-back" href="#chat">전체 채팅으로 돌아가기</a>
    <p className="muted">채팅과 읽음 상태는 이 브라우저에만 저장됩니다.</p>
    {roomId && !room && <Empty>채팅방을 찾을 수 없어요. <a href={projectUrl(project, 'rooms')}>채팅방 목록</a></Empty>}
    <div className={'chat-layout' + (room ? ' in-room' : '')}>
      <section className="room-list">
        <Heading title="채팅방">{peers.length > 0 && <button aria-expanded={creating} onClick={() => setCreating(!creating)}>{creating ? '닫기' : '1:1 채팅 열기'}</button>}</Heading>
        {!peers.length && <Empty>1:1 채팅을 시작할 팀원이 없어요.</Empty>}
        {creating && <form className="edit-form" onSubmit={event => {
          const peer = readFields(event)('peer')
          if (!peers.some(member => member.id === peer)) return
          const existing = project.rooms.find(item => item.type === 'direct' && item.member_ids?.includes(peer) && item.member_ids.includes(currentMemberId))
          const id = existing?.id ?? uid()
          if (!existing && !update(value => ({ ...value, rooms: [...value.rooms, { id, type: 'direct', name: null, member_ids: [currentMemberId, peer], messages: [] }] }))) return
          setCreating(false)
          location.hash = projectUrl(project, 'rooms/' + id)
        }}><label>대화 상대<select name="peer" required defaultValue=""><option value="" disabled>팀원 선택</option>{peers.map(peer => <option key={peer.id} value={peer.id}>{peer.username}</option>)}</select></label><button className="primary">대화 열기</button></form>}
        <RoomLinks project={project} roomId={roomId} onOpen={onRoomLink} />
      </section>
      <section className="conversation">
        {room ? <>
          <a className="mobile-back" href={projectUrl(project, 'rooms')}>채팅방 목록</a>
          <div className="conversation-heading">
            <Avatar name={roomTitle(project, room)} src={roomPeer(project, room)?.profile_url} group={room.type === 'group'} />
            <div><h2 className="text-preview" title={roomTitle(project, room)}>{roomTitle(project, room)}</h2><small>참여자 {room.member_ids?.length ?? 0}명</small></div>
          </div>
          {historyLength > 24 && <div className="history-toolbar"><button type="button" aria-disabled={historyLength <= historyLimit} onClick={() => {
            if (historyLength <= historyLimit) return
            const list = messageList.current
            if (list) scrollAnchor.current = { height: list.scrollHeight, top: list.scrollTop }
            setHistory({ key: messageKey, limit: Math.min(historyLength, historyLimit + 24) })
          }}>{historyLength > historyLimit ? '이전 메시지 보기' : '모든 메시지 표시됨'}</button><small role="status">{Math.max(0, historyLength - historyLimit)}개 남음</small></div>}
          <div className="messages" ref={messageList} tabIndex={0} aria-label="메시지 기록" onScroll={event =>
            saveMessagePosition(messageKey, historyLimit, event.currentTarget)} aria-live="polite">{room.messages.length ? room.messages.slice(-historyLimit).map(message => {
            const member = projectMembers(project).find(item => item.id === message.sender_id)
            const sender = member?.username ?? message.author ?? '알 수 없는 발신자'
            return <div className={'message' + (message.sender_id === currentMemberId ? ' own' : '')} key={message.id}>
              <Avatar name={sender} src={message.sender_id === currentMemberId ? photo : member?.profile_url} />
              <div className="message-content"><small>{sender}{message.created_at && <> · <time dateTime={message.created_at}>{chatTime(message.created_at)}</time></>}</small><p>{message.content}</p></div>
            </div>
          }) : <Empty>아직 메시지가 없어요.</Empty>}</div>
          <form className="composer" key={room.id} onSubmit={event => {
            event.preventDefault()
            const pending = unsentMessage.current
            const content = pending.trim()
            if (!content) return
            unsentMessage.current = ''
            const message = { id: uid(), sender_id: currentMemberId, content, created_at: new Date().toISOString() }
            if (!update(value => ({ ...value, rooms: value.rooms.map(item => item.id === room.id ? { ...item, messages: [...item.messages, message] } : item) }))) {
              unsentMessage.current = pending
              setChatFeedback('메시지를 저장하지 못했습니다. 입력을 유지했습니다.')
              composerInput.current?.focus()
              return
            }
            setDraft('')
            setChatFeedback('')
            composerInput.current?.focus()
          }}><input ref={composerInput} name="content" value={draft} onChange={event => {
            const next = event.target.value
            unsentMessage.current = next
            setDraft(next)
            setChatFeedback('')
          }} enterKeyHint="send" placeholder="메시지 입력" aria-label="메시지" required pattern=".*\S.*" title="공백 외의 내용을 입력하세요." /><button className="primary">보내기</button></form>
          {chatFeedback && <p className="status-feedback is-error" role="status">{chatFeedback}</p>}
        </> : !roomId && <Empty>대화할 채팅방을 선택하세요.</Empty>}
      </section>
    </div>
  </>
}
