import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../app/AuthProvider'
import { listRooms } from '../api/messaging'
import type { ChatRoom } from '../api/messaging'
import type { Project } from '../data'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { useListState } from '../shared/storage'
import { ProjectImage, themeFor } from '../shared/ui/Banner'
import { useLiveSocket } from './useLiveSocket'
import { Avatar } from '../shared/ui/Avatar'
import { Empty } from '../shared/ui/Content'
import { More, SearchField, searchMatches } from '../shared/ui/ListControls'
import { LoadingSkeleton } from '../shared/ui/LoadingSkeleton'
import { chatTime } from './model'

export function roomPeer(room: ChatRoom, memberId: string) {
  return room.type === 'direct' ? room.members.find(member => member.id !== memberId) : undefined
}

export function roomTitle(room: ChatRoom, memberId: string, project: Project) {
  if (room.type === 'group') return `${project.name} 단체 채팅`
  return roomPeer(room, memberId)?.username || room.name || '1:1 채팅'
}

function loopColor(projectId: string) {
  const key = Array.from(projectId).reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 0)
  // Spread consecutive IDs around the hue wheel; keep white initials readable at every hue.
  return `hsl(${key * 137 % 360} 50% 30%)`
}

export function RoomAvatar({ project, room, memberId }: { project: Project; room: ChatRoom; memberId: string }) {
  if (room.type !== 'group') return <Avatar name={roomTitle(room, memberId, project)} src={roomPeer(room, memberId)?.profile_url ?? undefined} />
  const theme = themeFor(project)
  return <span className="avatar chat-avatar room-project" aria-hidden="true" data-banner={theme}
    style={theme === 'loop' ? { backgroundColor: loopColor(project.id), color: 'white' } : undefined}>
    <span>{Array.from(project.name.trim())[0] || '·'}</span><ProjectImage project={project} />
  </span>
}

export function RoomLink({ project, room, current, directory, onOpen }: {
  project: Project; room: ChatRoom; current?: boolean; directory?: boolean; onOpen: RouteLinkClick
}) {
  const { member } = useAuth()
  const memberId = member?.id ?? ''
  const title = roomTitle(room, memberId, project)
  const time = chatTime(room.last_message?.created_at)
  return <a id={(directory ? 'directory-room-' : 'project-room-') + project.id + '/' + room.id}
    className={'room-row' + (current ? ' active' : '')} aria-current={current ? 'page' : undefined}
    href={projectUrl(project, 'rooms/' + room.id)} onClick={onOpen}>
    <RoomAvatar {...{ project, room, memberId }} />
    <span className="room-row-copy"><strong>{title}</strong>{directory && room.type !== 'group' && project.name !== title && <small className="project-meta">{project.name}</small>}<small>{room.last_message?.content || '아직 메시지가 없어요.'}</small></span>
    <span className="room-row-meta">
      {time && <time dateTime={room.last_message?.created_at}>{time}</time>}
      {room.unread_count > 0 && <span className="room-unread" aria-label={`읽지 않은 메시지 ${room.unread_count}개`}>{room.unread_count > 99 ? '99+' : room.unread_count}</span>}
    </span>
  </a>
}

// Project chat messages travel on the project socket, not the notification socket.
// Only a bounded set of projects keep sockets open while the directory is mounted.
function DirectoryUpdates({ projectId, onUpdate }: { projectId: string; onUpdate: () => void }) {
  const { accessToken } = useAuth()
  useLiveSocket('/chat/ws/projects/' + projectId, accessToken, event => {
    if (event.type && ['message', 'room_created', 'room_deleted'].includes(event.type)) onUpdate()
  }, onUpdate)
  return null
}

export function ChatDirectory({ projects, onOpen }: { projects: Project[]; onOpen: RouteLinkClick }) {
  const { member } = useAuth()
  const memberId = member?.id ?? ''
  const [query, setQuery] = useListState('chat-directory-query-' + memberId, '')
  const [limit, setLimit] = useListState('chat-directory-limit-' + memberId, 15)
  const projectIds = [...new Set(projects.map(project => project.id))]
  const projectKey = JSON.stringify(projectIds)
  const currentProjectIds = useRef(projectIds)
  useLayoutEffect(() => { currentProjectIds.current = projectIds }, [projectIds])
  // null marks a failed read for this project, distinct from a successful empty list.
  const [roomsByProject, setRoomsByProject] = useState(new Map<string, ChatRoom[] | null>())
  const [loading, setLoading] = useState(true)
  const failed = projectIds.some(id => roomsByProject.get(id) === null)
  const [revision, setRevision] = useState(0)
  const queue = useRef<(id: string) => void>(() => {})
  useEffect(() => {
    const ids = currentProjectIds.current
    const controller = new AbortController()
    // A project may return before this reload finishes. Never reuse a removed preview.
    const accessible = new Set(ids)
    setRoomsByProject(previous => new Map([...previous].filter(([id]) => accessible.has(id))))
    setLoading(true)
    async function load() {
      const found = new Map<string, ChatRoom[] | null>()
      for (let index = 0; index < ids.length && !controller.signal.aborted; index += 4) {
        const batch = ids.slice(index, index + 4)
        const result = await Promise.allSettled(batch.map(id => listRooms(id, controller.signal)))
        result.forEach((entry, position) => {
          found.set(batch[position], entry.status === 'fulfilled' ? entry.value : null)
        })
      }
      if (!controller.signal.aborted) {
        setRoomsByProject(found)
        setLoading(false)
      }
    }
    const dirty = new Set<string>()
    let running = true
    let timer: number | undefined
    async function synchronize() {
      running = true
      while (!controller.signal.aborted && !document.hidden && dirty.size) {
        const id = dirty.values().next().value!
        dirty.delete(id)
        const rooms = await listRooms(id, controller.signal).catch(() => null)
        if (!controller.signal.aborted) setRoomsByProject(previous => new Map(previous).set(id, rooms))
      }
      running = false
    }
    queue.current = id => {
      if (document.hidden || !accessible.has(id)) return
      dirty.add(id)
      if (!running && timer === undefined) timer = window.setTimeout(() => { timer = undefined; void synchronize() }, 100)
    }
    const catchUp = () => { if (!document.hidden) ids.forEach(queue.current) }
    document.addEventListener('visibilitychange', catchUp)
    window.addEventListener('online', catchUp)
    // Socket open precedes server subscription, so even connected projects can miss events.
    const poll = ids.length ? window.setInterval(catchUp, 25_000) : undefined
    void load().then(synchronize)
    return () => {
      controller.abort()
      document.removeEventListener('visibilitychange', catchUp)
      window.removeEventListener('online', catchUp)
      window.clearTimeout(timer)
      if (poll !== undefined) window.clearInterval(poll)
    }
  }, [projectKey, memberId, revision])

  const accessibleRecords = useMemo(() => projects.flatMap(project =>
    (roomsByProject.get(project.id) ?? []).map(room => ({ project, room }))), [projects, roomsByProject])
  const results = useMemo(() => accessibleRecords.filter(({ project, room }) => searchMatches(query, project.name, roomTitle(room, memberId, project), room.last_message?.content ?? ''))
    .sort((left, right) => (right.room.last_message?.created_at ?? '').localeCompare(left.room.last_message?.created_at ?? '')), [accessibleRecords, query, memberId])
  const nextRoom = results[limit]
  return <section className="chat-directory" aria-label="전체 채팅" aria-busy={loading}>
    {projectIds.slice(0, 6).map(id => <DirectoryUpdates key={id} projectId={id} onUpdate={() => queue.current(id)} />)}
    <SearchField className="chat-directory-search" label="프로젝트 또는 채팅방 검색" placeholder="프로젝트명, 채팅방, 팀원 이름, 마지막 메시지로 찾기" value={query} onChange={next => {
      setQuery(next)
      setLimit(15)
    }} />
    {query.trim() && <p className="muted" role="status">검색 결과 {results.length}개</p>}
    {loading && !accessibleRecords.length && <LoadingSkeleton label="채팅방을 불러오는 중이에요." />}
    {failed && <button type="button" disabled={loading} onClick={() => setRevision(value => value + 1)}>채팅방 다시 불러오기</button>}
    {failed && <div role="alert">일부 채팅방을 불러오지 못했어요.</div>}
    {results.slice(0, limit).map(({ project, room }) => <RoomLink key={project.id + '/' + room.id} project={project} room={room} directory onOpen={onOpen} />)}
    {!loading && !failed && !results.length && (query.trim()
      ? <Empty action={<button type="button" onClick={() => { setQuery(''); setLimit(15) }}>검색 지우기</button>}>검색 결과가 없어요.</Empty>
      : <Empty action={<a href="#projects">프로젝트 목록 보기</a>}>참여 중인 프로젝트 채팅이 없어요. 프로젝트에 참여하면 단체 채팅이 열려요.</Empty>)}
    {results.length > 15 && <More shown={limit} total={results.length} label="채팅방" nextId={nextRoom && 'directory-room-' + nextRoom.project.id + '/' + nextRoom.room.id} onMore={() => setLimit(value => value + 15)} />}
  </section>
}
