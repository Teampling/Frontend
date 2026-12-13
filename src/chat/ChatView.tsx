import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useAuth } from '../app/AuthProvider'
import { apiErrorMessage } from '../api/client'
import { deleteDirectRoom, listMessages, listRooms, markRoomRead, openDirectRoom } from '../api/messaging'
import type { ChatMessage, ChatRoom } from '../api/messaging'
import type { Project } from '../data'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import { useListState } from '../shared/storage'
import { Avatar } from '../shared/ui/Avatar'
import { Empty, Heading } from '../shared/ui/Content'
import { readFields } from '../shared/ui/FormFields'
import { LoadingSkeleton } from '../shared/ui/LoadingSkeleton'
import { SearchField, searchMatches } from '../shared/ui/ListControls'
import { SmartText } from '../shared/ui/SmartText'
import { TaskEditor } from '../tasks/TaskEditor'
import { HistorySearch } from './HistorySearch'
import { chatOrigin, messageTask, sendOnEnter } from './actions'
import { RoomLink, roomPeer, roomTitle } from './RoomLists'
import { useLiveSocket } from './useLiveSocket'

function mergeMessages(...lists: ChatMessage[][]) {
  return [...new Map(lists.flat().map(item => [item.id, item])).values()].sort((a, b) => a.created_at.localeCompare(b.created_at))
}

export function ChatView({ project, roomId, photo, onRoomLink, returnTo, reload }: {
  project: Project; roomId?: string; photo: string; onRoomLink: RouteLinkClick; returnTo?: string; reload?: () => Promise<void>
}) {
  const { member, accessToken } = useAuth()
  const memberId = member?.id ?? ''
  const [rooms, setRooms] = useState<ChatRoom[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [roomsLoading, setRoomsLoading] = useState(true)
  const [historyLoading, setHistoryLoading] = useState(Boolean(roomId))
  const [historyLoaded, setHistoryLoaded] = useState(false)
  const [more, setMore] = useState(false)
  const [creating, setCreating] = useState(false)
  const [acting, setActing] = useState(false)
  const [roomsError, setRoomsError] = useState('')
  const [chatError, setChatError] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [typing, setTyping] = useState<Record<string, string>>({})
  const [online, setOnline] = useState<Record<string, boolean>>({})
  const [draft, setDraft] = useListState('chat-draft-' + memberId + '/' + (roomId ?? ''), '')
  const [query, setQuery] = useListState('chat-query-' + memberId + '/' + project.id, '')
  const messagesRef = useRef<HTMLDivElement>(null)
  const [searching, setSearching] = useState(false)
  const [source, setSource] = useState<ChatMessage>()
  const composing = useRef(false)
  const searchButton = useRef<HTMLButtonElement>(null)
  const taskButton = useRef<HTMLButtonElement | null>(null)
  const roomRequest = useRef<AbortController | null>(null)
  const historyRequest = useRef<AbortController | null>(null)
  const pending = useRef<{ text: string; timer: number } | null>(null)
  const typingTimer = useRef<number | undefined>(undefined)
  const incomingTypingTimers = useRef(new Map<string, number>())
  const action = useRef(false)
  const lastRead = useRef<string | undefined>(undefined)
  const anchor = useRef<{ top: number; height: number } | undefined>(undefined)
  const room = rooms.find(item => item.id === roomId)
  const showHistorySkeleton = historyLoading && !historyLoaded && !messages.length
  const roomPath = chatOrigin(project, returnTo)
  const backLabel = roomPath === '#chat' ? '전체 채팅' : '채팅방 목록'
  const taskSeed = room && source ? messageTask(project, room, source)?.initial : undefined
  const title = room && roomTitle(room, memberId)
  const historyActive = !searching && !taskSeed
  const peers = projectMembers(project).filter(item => item.id !== memberId)

  const refreshRooms = useCallback(async () => {
    roomRequest.current?.abort()
    const request = new AbortController()
    roomRequest.current = request
    setRoomsError('')
    try {
      const next = await listRooms(project.id, request.signal)
      if (!request.signal.aborted) setRooms(next)
    } catch (error) {
      if (!request.signal.aborted) setRoomsError(apiErrorMessage(error))
    } finally {
      if (!request.signal.aborted) setRoomsLoading(false)
    }
  }, [project.id])

  const loadHistory = useCallback(async (offset = 0) => {
    if (!roomId) return
    if (offset && historyRequest.current) return
    historyRequest.current?.abort()
    const request = new AbortController()
    historyRequest.current = request
    setHistoryLoading(true)
    setChatError('')
    try {
      const next = await listMessages(roomId, offset, request.signal)
      if (request.signal.aborted) return
      const list = messagesRef.current
      if (offset && list) anchor.current = { top: list.scrollTop, height: list.scrollHeight }
      setMessages(current => mergeMessages(current, next))
      setMore(next.length === 50)
      setHistoryLoaded(true)
    } catch (error) {
      if (!request.signal.aborted) setChatError(apiErrorMessage(error))
    } finally {
      if (!request.signal.aborted) {
        historyRequest.current = null
        setHistoryLoading(false)
      }
    }
  }, [roomId])

  useEffect(() => {
    void refreshRooms()
    void loadHistory()
    return () => {
      roomRequest.current?.abort()
      historyRequest.current?.abort()
      window.clearTimeout(pending.current?.timer)
      window.clearTimeout(typingTimer.current)
      incomingTypingTimers.current.forEach(timer => window.clearTimeout(timer))
    }
  }, [refreshRooms, loadHistory])

  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport || !roomId) return
    const root = document.documentElement
    const sync = () => root.style.setProperty('--chat-viewport-height', viewport.height + 'px')
    sync()
    viewport.addEventListener('resize', sync)
    return () => {
      viewport.removeEventListener('resize', sync)
      root.style.removeProperty('--chat-viewport-height')
    }
  }, [roomId])

  useLayoutEffect(() => {
    const list = messagesRef.current
    if (!list || !historyActive) return
    const position = anchor.current
    list.scrollTop = position ? position.top + list.scrollHeight - position.height : list.scrollHeight
    anchor.current = undefined
  }, [messages, room?.id, historyActive])

  const latest = messages.at(-1)?.id
  const unreadCount = room?.unread_count
  useEffect(() => {
    if (!historyActive || !roomId || !latest || !unreadCount || lastRead.current === latest) return
    lastRead.current = latest
    void markRoomRead(roomId, latest).then(refreshRooms).catch(error => {
      if (lastRead.current === latest) lastRead.current = undefined
      setChatError(apiErrorMessage(error))
    })
  }, [roomId, latest, unreadCount, refreshRooms, historyActive])

  const socket = useLiveSocket('/chat/ws/projects/' + project.id, accessToken, event => {
    if (event.type === 'room_created') {
      void refreshRooms()
      return
    }
    if (event.type === 'room_deleted') {
      const removed = event.data as { room_id?: string } | undefined
      if (removed?.room_id === roomId) location.hash = roomPath
      else void refreshRooms()
      return
    }
    if (event.type === 'typing' || event.type === 'presence') {
      const signal = event.data as { room_id?: string; member_id?: string; username?: string; is_typing?: boolean; online?: boolean } | undefined
      const id = signal?.member_id
      if (!id || id === memberId || signal?.room_id !== roomId) return
      if (event.type === 'presence') setOnline(current => ({ ...current, [id]: Boolean(signal.online) }))
      else {
        window.clearTimeout(incomingTypingTimers.current.get(id))
        setTyping(current => ({ ...current, [id]: signal.is_typing ? signal.username || '팀원' : '' }))
        if (signal.is_typing) incomingTypingTimers.current.set(id, window.setTimeout(() => {
          setTyping(current => ({ ...current, [id]: '' }))
          incomingTypingTimers.current.delete(id)
        }, 4000))
      }
      return
    }
    if (event.type !== 'message') return
    const message = event.data as ChatMessage | undefined
    if (!message?.id) return
    void refreshRooms()
    if (message.chat_room_id !== roomId) return
    setMessages(current => mergeMessages(current, [message]))
    if (message.sender_id === memberId && pending.current?.text === message.content) {
      window.clearTimeout(pending.current.timer)
      pending.current = null
      setWaiting(false)
      setDraft(current => current.trim() === message.content ? '' : current)
      setChatError('')
    }
  }, () => {
    void refreshRooms()
    void loadHistory()
  })

  useEffect(() => {
    if (!roomId || socket.connection !== 'ready') return
    socket.send({ type: 'focus', room_id: roomId })
    return () => { socket.send({ type: 'blur' }) }
  }, [roomId, socket.connection])

  function stopTyping() {
    window.clearTimeout(typingTimer.current)
    typingTimer.current = undefined
    if (roomId) socket.send({ type: 'typing_stop', room_id: roomId })
  }

  function updateDraft(text: string) {
    setDraft(text)
    if (!roomId) return
    if (!text.trim()) {
      stopTyping()
      return
    }
    if (typingTimer.current === undefined) socket.send({ type: 'typing_start', room_id: roomId })
    window.clearTimeout(typingTimer.current)
    typingTimer.current = window.setTimeout(stopTyping, 1500)
  }

  async function run(actionToRun: () => Promise<void>) {
    if (action.current) return
    action.current = true
    setActing(true)
    setRoomsError('')
    try { await actionToRun() }
    catch (error) { setRoomsError(apiErrorMessage(error)) }
    finally {
      action.current = false
      setActing(false)
    }
  }

  function closeTask() {
    setSource(undefined)
    requestAnimationFrame(() => taskButton.current?.focus())
  }

  function renderMessage(message: ChatMessage) {
    if (!room || message.chat_room_id !== room.id) return null
    const own = message.sender_id === memberId
    const name = message.sender?.username || '알 수 없는 발신자'
    const task = messageTask(project, room, message)
    return <div className={'message' + (own ? ' own' : '')} key={message.id}>
      <Avatar name={name} src={own ? photo : message.sender?.profile_url ?? undefined} />
      <div className="message-content">
        <small>{name} · <time dateTime={message.created_at}>{new Date(message.created_at).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })}</time></small>
        <p><SmartText text={message.content} /></p>
        {task?.href ? <a className="message-task" id={'linked-task-' + message.id} href={task.href} onClick={onRoomLink}>연결된 할 일 보기</a>
          : task?.initial && <button className="message-task" type="button" onClick={event => {
            taskButton.current = event.currentTarget
            setSource(message)
          }}>할 일로 만들기</button>}
      </div>
    </div>
  }

  const matches = rooms.filter(item => searchMatches(query, roomTitle(item, memberId)))
  return <>
    {taskSeed && <TaskEditor project={project} initial={taskSeed} onClose={closeTask} onSaved={async () => {
      closeTask()
      try { await reload?.() }
      catch { setChatError('할 일은 저장했지만 목록을 새로 불러오지 못했어요. 새로고침해 주세요.') }
    }} />}
    {!taskSeed && <a className="task-back" href={roomId ? roomPath : '#chat'}>← {roomId ? backLabel : '전체 채팅'}</a>}
    {roomsError && <div role="alert" className="status-feedback is-error">{roomsError} <button type="button" onClick={() => void refreshRooms()}>다시 시도</button></div>}
    {roomId && !room && !roomsLoading && !roomsError && <Empty>채팅방을 찾을 수 없어요. <a href={roomPath}>채팅방 목록</a></Empty>}
    <div hidden={Boolean(taskSeed)} className={'chat-layout' + (room && !taskSeed ? ' in-room' : '')}>
      <section className="room-list">
        <Heading title="채팅방">{peers.length > 0 && <button type="button" aria-expanded={creating} onClick={() => setCreating(current => !current)}>{creating ? '닫기' : '1:1 채팅 열기'}</button>}</Heading>
        {creating && <form className="edit-form" onSubmit={event => {
          const id = readFields(event)('peer')
          if (!id) return
          void run(async () => {
            const next = await openDirectRoom(project.id, id)
            location.hash = projectUrl(project, 'rooms/' + next.id)
          })
        }}><label>대화 상대<select name="peer" required defaultValue=""><option value="" disabled>팀원 선택</option>{peers.map(peer => <option key={peer.id} value={peer.id}>{peer.username}</option>)}</select></label><button className="primary" disabled={acting}>대화 열기</button></form>}
        <SearchField label="채팅방 검색" placeholder="채팅방 또는 팀원 이름으로 찾기" value={query} onChange={setQuery} />
        <div className="room-links" role="region" tabIndex={matches.length ? 0 : undefined} aria-label="프로젝트 채팅방">
          {roomsLoading && !rooms.length && <LoadingSkeleton label="채팅방을 불러오는 중이에요." />}
          {!roomsLoading && !roomsError && !matches.length && <Empty>{query.trim() ? '검색 결과가 없어요.' : '채팅방이 없어요.'}</Empty>}
          {(['group', 'direct'] as const).map(type => {
            const group = matches.filter(item => item.type === type)
            return group.length > 0 && <section key={type}><h3>{type === 'group' ? '단체 채팅' : '1:1 채팅'}</h3>{group.map(item =>
              <RoomLink key={item.id} project={project} room={item} current={item.id === roomId} onOpen={onRoomLink} />)}</section>
          })}
        </div>
      </section>
      <section className="conversation">
        {room ? <>
          <a className="mobile-back" href={roomPath}>← {backLabel}</a>
          <div className="conversation-heading">
            <Avatar name={roomTitle(room, memberId)} src={roomPeer(room, memberId)?.profile_url ?? undefined} group={room.type === 'group'} />
            <div><h2 className="text-preview">{title === project.name && room.type === 'group' ? '전체 대화' : title}</h2><small>참여자 {room.members.length}명{Object.values(online).some(Boolean) && ' · 대화 보는 중'}</small></div>
            <button type="button" className="message-search-toggle" ref={searchButton} aria-expanded={searching} aria-label="대화 내용 검색" onClick={() => setSearching(!searching)}>검색</button>
            {room.type === 'direct' && <button type="button" disabled={acting} onClick={() => {
              if (window.confirm('이 1:1 채팅방을 삭제할까요?')) void run(async () => {
                await deleteDirectRoom(room.id)
                location.hash = roomPath
              })
            }}>삭제</button>}
          </div>
          {searching ? <HistorySearch roomId={room.id} renderMessage={renderMessage} close={() => {
            setSearching(false)
            searchButton.current?.focus()
          }} /> : <>
          {more && <div className="history-toolbar"><button type="button" disabled={historyLoading} onClick={() => void loadHistory(messages.length)}>이전 메시지 보기</button></div>}
          <div className="messages" ref={messagesRef} tabIndex={0} aria-label="메시지 기록" aria-busy={historyLoading && !showHistorySkeleton} aria-live={showHistorySkeleton ? undefined : "polite"}>
            {showHistorySkeleton && <LoadingSkeleton variant="messages" label="메시지를 불러오는 중이에요." />}
            {messages.map(renderMessage)}
            {(!historyLoading || historyLoaded) && !chatError && !messages.length && <Empty>아직 메시지가 없어요.</Empty>}
          </div>
          {chatError && <div role="alert" className="status-feedback is-error">{chatError} <button type="button" onClick={() => void loadHistory()}>다시 불러오기</button></div>}
          {Object.values(typing).some(Boolean) && <p className="muted text-preview" role="status">{Object.values(typing).filter(Boolean).join(', ')} 입력 중</p>}
          {socket.connection !== 'ready' && <p role="status" className="muted">{socket.connection === 'offline'
            ? '채팅 연결이 끊겼어요. 연결 상태를 확인해 주세요.'
            : '채팅에 연결하는 중이에요. 연결되면 보낼 수 있어요.'}</p>}
          <form className="composer" onSubmit={event => {
            const text = readFields(event)('content')
            if (composing.current || !text || pending.current || !socket.send({ type: 'message', room_id: room.id, content: text })) return
            stopTyping()
            setWaiting(true)
            setChatError('')
            pending.current = { text, timer: window.setTimeout(() => {
              pending.current = null
              setWaiting(false)
              setChatError('전송 확인을 받지 못했어요. 이력을 다시 불러온 뒤 재시도해 주세요.')
              void loadHistory()
            }, 12000) }
          }}><textarea name="content" rows={2} value={draft} onChange={event => updateDraft(event.target.value)}
            onBlur={() => { composing.current = false; stopTyping() }}
            onCompositionStart={() => { composing.current = true }} onCompositionEnd={() => { composing.current = false }}
            onKeyDown={event => {
              if (composing.current || !sendOnEnter(event.nativeEvent)) return
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }}
            placeholder="메시지 입력 · Shift+Enter 줄바꿈" aria-label="메시지" required />
            <button className="primary" disabled={waiting || socket.connection !== 'ready' || !draft.trim()}>{waiting ? '보내는 중' : '보내기'}</button>
          </form>
          </>}
        </> : !roomId && <Empty>대화할 채팅방을 선택하세요.</Empty>}
      </section>
    </div>
  </>
}