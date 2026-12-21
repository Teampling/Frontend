import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useAuth } from '../app/AuthProvider'
import { apiErrorMessage } from '../api/client'
import { deleteDirectRoom, listMessages, listRooms, markRoomRead, openDirectRoom } from '../api/messaging'
import type { ChatMessage, ChatRoom } from '../api/messaging'
import type { Project } from '../data'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { useListState } from '../shared/storage'
import { Empty } from '../shared/ui/Content'
import { LoadingSkeleton } from '../shared/ui/LoadingSkeleton'
import { TaskEditor } from '../tasks/TaskEditor'
import { ChatComposer } from './ChatComposer'
import { MessageBubble, OutgoingBubble } from './ChatMessages'
import { ChatRoomList } from './ChatRoomList'
import { HistorySearch } from './HistorySearch'
import { chatOrigin, messageTask } from './actions'
import { presenceLabel, reconcileOutgoing, settleOutgoing } from './model'
import type { OutgoingMessage } from './model'
import { RoomAvatar, roomPeer, roomTitle } from './RoomLists'
import { useLiveSocket } from './useLiveSocket'

function mergeMessages(...lists: ChatMessage[][]) {
  return [...new Map(lists.flat().map(item => [item.id, item])).values()].sort((a, b) => a.created_at.localeCompare(b.created_at))
}

// Each failure keeps the action that failed, so its retry button repeats
// that action (read marking, room creation, deletion) instead of reloading.
type ActionError = { message: string; retryLabel: string; retry: () => void }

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
  const [roomsError, setRoomsError] = useState<ActionError>()
  const [chatError, setChatError] = useState<ActionError>()
  const [typing, setTyping] = useState<Record<string, string>>({})
  const [online, setOnline] = useState<Record<string, string>>({})
  const [draft, setDraft] = useListState('chat-draft-' + memberId + '/' + (roomId ?? ''), '')
  const [query, setQuery] = useListState('chat-query-' + memberId + '/' + project.id, '')
  // Outgoing bubbles survive leaving the room: a failed message can still be
  // resent or discarded when the user comes back.
  const [outgoing, setOutgoing] = useListState<OutgoingMessage[]>('chat-outgoing-' + memberId + '/' + project.id, [])
  const outgoingRef = useRef(outgoing)
  outgoingRef.current = outgoing
  const setOutgoingRef = useRef(setOutgoing)
  setOutgoingRef.current = setOutgoing
  const messagesRef = useRef<HTMLDivElement>(null)
  const [searching, setSearching] = useState(false)
  const [source, setSource] = useState<ChatMessage>()
  const composing = useRef(false)
  const searchButton = useRef<HTMLButtonElement>(null)
  const taskButton = useRef<HTMLButtonElement | null>(null)
  const roomRequest = useRef<AbortController | null>(null)
  const historyRequest = useRef<AbortController | null>(null)
  const outgoingTimers = useRef(new Map<string, number>())
  const typingTimer = useRef<number | undefined>(undefined)
  const incomingTypingTimers = useRef(new Map<string, number>())
  const action = useRef(false)
  const lastRead = useRef<string | undefined>(undefined)
  const anchor = useRef<{ top: number; height: number } | undefined>(undefined)
  const room = rooms.find(item => item.id === roomId)
  const roomOutgoing = outgoing.filter(item => item.roomId === roomId)
  const showHistorySkeleton = historyLoading && !historyLoaded && !messages.length
  const roomPath = chatOrigin(project, returnTo)
  const backLabel = roomPath === '#chat' ? '전체 채팅' : '채팅방 목록'
  const taskSeed = room && source ? messageTask(project, room, source)?.initial : undefined
  const title = room && roomTitle(room, memberId, project)
  const historyActive = !searching && !taskSeed
  const viewing = presenceLabel(Object.values(online))

  const refreshRooms = useCallback(async () => {
    roomRequest.current?.abort()
    const request = new AbortController()
    roomRequest.current = request
    setRoomsError(undefined)
    try {
      const next = await listRooms(project.id, request.signal)
      if (!request.signal.aborted) setRooms(next)
    } catch (error) {
      if (!request.signal.aborted) setRoomsError({
        message: apiErrorMessage(error), retryLabel: '채팅방 다시 불러오기',
        retry: () => void refreshRooms(),
      })
    } finally {
      if (!request.signal.aborted) setRoomsLoading(false)
    }
  }, [project.id])

  const loadHistory = useCallback(async (offset = 0): Promise<ChatMessage[] | undefined> => {
    if (!roomId) return undefined
    if (offset && historyRequest.current) return undefined
    historyRequest.current?.abort()
    const request = new AbortController()
    historyRequest.current = request
    setHistoryLoading(true)
    setChatError(undefined)
    try {
      const next = await listMessages(roomId, offset, request.signal)
      if (request.signal.aborted) return undefined
      const list = messagesRef.current
      if (offset && list) anchor.current = { top: list.scrollTop, height: list.scrollHeight }
      setMessages(current => mergeMessages(current, next))
      setOutgoingRef.current(current => reconcileOutgoing(current, roomId, next.filter(item => item.sender_id === memberId)))
      setMore(next.length === 50)
      setHistoryLoaded(true)
      return next
    } catch (error) {
      if (!request.signal.aborted) setChatError({
        message: apiErrorMessage(error),
        retryLabel: offset ? '이전 메시지 다시 불러오기' : '메시지 다시 불러오기',
        retry: () => void loadHistory(offset),
      })
      return undefined
    } finally {
      if (!request.signal.aborted) {
        historyRequest.current = null
        setHistoryLoading(false)
      }
    }
  }, [roomId, memberId])

  useEffect(() => {
    void refreshRooms()
    void loadHistory()
    return () => {
      roomRequest.current?.abort()
      historyRequest.current?.abort()
      window.clearTimeout(typingTimer.current)
      incomingTypingTimers.current.forEach(timer => window.clearTimeout(timer))
    }
  }, [refreshRooms, loadHistory])

  // A bubble still marked sending when this screen mounts was left mid-send;
  // its delivery is unknown until history reconciliation settles it.
  useEffect(() => {
    setOutgoing(current => current.map(item => item.status === 'sending' ? { ...item, status: 'unknown' as const } : item))
    const timers = outgoingTimers.current
    return () => timers.forEach(timer => window.clearTimeout(timer))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
  }, [messages, roomOutgoing.length, room?.id, historyActive])

  const markRead = useCallback((targetRoom: string, messageId: string) => {
    void markRoomRead(targetRoom, messageId).then(refreshRooms).catch(error => {
      if (lastRead.current === messageId) lastRead.current = undefined
      setChatError({
        message: '읽음 처리를 완료하지 못했어요. ' + apiErrorMessage(error),
        retryLabel: '읽음 처리 다시 시도',
        retry: () => markRead(targetRoom, messageId),
      })
    })
  }, [refreshRooms])

  const latest = messages.at(-1)?.id
  const unreadCount = room?.unread_count
  useEffect(() => {
    if (!historyActive || !roomId || !latest || !unreadCount || lastRead.current === latest) return
    lastRead.current = latest
    markRead(roomId, latest)
  }, [roomId, latest, unreadCount, markRead, historyActive])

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
      if (event.type === 'presence') {
        setOnline(current => ({ ...current, [id]: signal.online ? signal.username || '팀원' : '' }))
      } else {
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
    if (message.sender_id === memberId) {
      setOutgoing(current => settleOutgoing(current, message.chat_room_id, message.content))
    }
    if (message.chat_room_id !== roomId) return
    setMessages(current => mergeMessages(current, [message]))
  }, () => {
    void refreshRooms()
    void loadHistory()
  })

  useEffect(() => {
    if (!roomId || socket.connection !== 'ready') return
    socket.send({ type: 'focus', room_id: roomId })
    return () => { socket.send({ type: 'blur' }) }
  }, [roomId, socket.connection])

  // Presence and typing belong to one room and one connection; never carry
  // them into another room or keep them after a drop.
  useEffect(() => {
    setOnline({})
    setTyping({})
    incomingTypingTimers.current.forEach(timer => window.clearTimeout(timer))
    incomingTypingTimers.current.clear()
  }, [roomId])
  useEffect(() => {
    if (socket.connection === 'ready') return
    setOnline({})
    setTyping({})
  }, [socket.connection])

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

  async function confirmOutgoing(id: string) {
    outgoingTimers.current.delete(id)
    const item = outgoingRef.current.find(entry => entry.id === id)
    if (!item || item.status !== 'sending') return
    // The echo may simply be late; check the record before calling it failed.
    const history = item.roomId === roomId ? await loadHistory() : undefined
    const delivered = history?.some(message => message.sender_id === memberId &&
      message.content === item.text &&
      Math.abs(new Date(message.created_at).getTime() - item.sentAt) < 180_000)
    setOutgoing(current => delivered
      ? current.filter(entry => entry.id !== id)
      : current.map(entry => entry.id === id && entry.status === 'sending' ? { ...entry, status: 'failed' as const } : entry))
  }

  function scheduleOutgoing(item: OutgoingMessage) {
    window.clearTimeout(outgoingTimers.current.get(item.id))
    outgoingTimers.current.set(item.id, window.setTimeout(() => void confirmOutgoing(item.id), 12000))
  }

  function sendMessage(text: string) {
    if (!room) return
    const item: OutgoingMessage = {
      id: crypto.randomUUID(), roomId: room.id, text, status: 'sending', sentAt: Date.now(),
    }
    const sent = socket.send({ type: 'message', room_id: room.id, content: text })
    setOutgoing(current => [...current.slice(-19), sent ? item : { ...item, status: 'failed' as const }])
    if (sent) scheduleOutgoing(item)
    stopTyping()
    setDraft('')
    setChatError(undefined)
  }

  function resend(item: OutgoingMessage) {
    if (socket.connection !== 'ready') return
    const next = { ...item, status: 'sending' as const, sentAt: Date.now() }
    const sent = socket.send({ type: 'message', room_id: item.roomId, content: item.text })
    setOutgoing(current => current.map(entry => entry.id === item.id
      ? sent ? next : { ...item, status: 'failed' as const } : entry))
    if (sent) scheduleOutgoing(next)
  }

  function discard(item: OutgoingMessage) {
    window.clearTimeout(outgoingTimers.current.get(item.id))
    outgoingTimers.current.delete(item.id)
    setOutgoing(current => current.filter(entry => entry.id !== item.id))
  }

  async function run(actionToRun: () => Promise<void>, retryLabel: string) {
    if (action.current) return
    action.current = true
    setActing(true)
    setRoomsError(undefined)
    try { await actionToRun() }
    catch (error) {
      setRoomsError({
        message: apiErrorMessage(error), retryLabel,
        retry: () => void run(actionToRun, retryLabel),
      })
    } finally {
      action.current = false
      setActing(false)
    }
  }

  function closeTask() {
    setSource(undefined)
    requestAnimationFrame(() => taskButton.current?.focus())
  }

  function openTask(message: ChatMessage, trigger: HTMLButtonElement) {
    taskButton.current = trigger
    setSource(message)
  }

  function renderMessage(message: ChatMessage) {
    if (!room || message.chat_room_id !== room.id) return null
    return <MessageBubble key={message.id} {...{ message, room, project, memberId, photo, onRoomLink }} onCreateTask={openTask} />
  }

  function openDirect(id: string) {
    void run(async () => {
      const next = await openDirectRoom(project.id, id)
      location.hash = projectUrl(project, 'rooms/' + next.id)
    }, '대화 다시 열기')
  }

  const groupRoom = rooms.find(item => item.type === 'group')
  return <>
    {taskSeed && <TaskEditor project={project} initial={taskSeed} onClose={closeTask} onSaved={async () => {
      closeTask()
      try { await reload?.() }
      catch {
        setChatError({
          message: '할 일은 저장했지만 목록을 새로 불러오지 못했어요.',
          retryLabel: '목록 다시 불러오기',
          retry: () => void reload?.().then(() => setChatError(undefined)).catch(() => {}),
        })
      }
    }} />}
    {!taskSeed && <a className="task-back" href={roomId ? roomPath : '#chat'}>← {roomId ? backLabel : '전체 채팅'}</a>}
    {roomsError && <div role="alert" className="status-feedback is-error">{roomsError.message} <button type="button" onClick={roomsError.retry}>{roomsError.retryLabel}</button></div>}
    {roomId && !room && !roomsLoading && !roomsError && <Empty action={<a href={roomPath}>채팅방 목록으로 가기</a>}>채팅방을 찾을 수 없어요.</Empty>}
    <div hidden={Boolean(taskSeed)} className={'chat-layout' + (room && !taskSeed ? ' in-room' : '')}>
      <ChatRoomList {...{ project, memberId, roomId, onRoomLink, rooms, query, setQuery }}
        loading={roomsLoading} failed={Boolean(roomsError)} direct={{ creating, setCreating, acting, openDirect }} />
      <section className="conversation">
        {room ? <>
          <a className="mobile-back" href={roomPath}>← {backLabel}</a>
          <div className="conversation-heading">
            <RoomAvatar {...{ project, room, memberId }} />
            <div><h2 className="text-preview">{title}</h2><small>참여자 {room.members.length}명{viewing && ` · ${viewing}`}</small></div>
            <button type="button" className="message-search-toggle" ref={searchButton} aria-expanded={searching} aria-label="대화 내용 검색" onClick={() => setSearching(!searching)}>검색</button>
            {room.type === 'direct' && <button type="button" disabled={acting} onClick={() => {
              const peerName = roomPeer(room, memberId)?.username
              const subject = peerName ? `‘${peerName}’님과의 1:1 채팅방` : '이 1:1 채팅방'
              if (window.confirm(`${subject}을 삭제할까요?\n삭제하면 상대방에게도 이 방과 대화 기록이 보이지 않게 돼요. 삭제한 방은 되돌릴 수 없어요.`)) void run(async () => {
                await deleteDirectRoom(room.id)
                location.hash = roomPath
              }, '삭제 다시 시도')
            }}>삭제</button>}
          </div>
          {room.type === 'direct' && <p className="muted direct-hint">메시지를 할 일로 만들기는 단체 채팅에서만 쓸 수 있어요.</p>}
          {searching ? <HistorySearch roomId={room.id} renderMessage={renderMessage} close={() => {
            setSearching(false)
            searchButton.current?.focus()
          }} /> : <>
          {more && <div className="history-toolbar"><button type="button" disabled={historyLoading} onClick={() => void loadHistory(messages.length)}>이전 메시지 보기</button></div>}
          <div className="messages" ref={messagesRef} tabIndex={0} aria-label="메시지 기록" aria-busy={historyLoading && !showHistorySkeleton} aria-live={showHistorySkeleton ? undefined : "polite"}>
            {showHistorySkeleton && <LoadingSkeleton variant="messages" label="메시지를 불러오는 중이에요." />}
            {messages.map(renderMessage)}
            {roomOutgoing.map(item => <OutgoingBubble key={item.id} {...{ item, photo, resend, discard }}
              name={member?.username || '나'} connected={socket.connection === 'ready'} />)}
            {(!historyLoading || historyLoaded) && !chatError && !messages.length && !roomOutgoing.length &&
              <Empty>아직 메시지가 없어요. 첫 메시지를 보내 보세요.</Empty>}
          </div>
          {chatError && <div role="alert" className="status-feedback is-error">{chatError.message} <button type="button" onClick={chatError.retry}>{chatError.retryLabel}</button></div>}
          <ChatComposer {...{ typing, draft, composing, updateDraft, stopTyping, sendMessage }}
            connection={socket.connection} reconnect={socket.reconnect} />
          </>}
        </> : !roomId && <Empty action={groupRoom && <a href={projectUrl(project, 'rooms/' + groupRoom.id)} onClick={onRoomLink}>단체 채팅 열기</a>}>
          대화할 채팅방을 선택해 주세요.
        </Empty>}
      </section>
    </div>
  </>
}
