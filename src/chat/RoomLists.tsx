import { useLayoutEffect, useRef } from 'react'
import type { Project, Room } from '../data'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { useListState } from '../shared/storage'
import { Avatar } from '../shared/ui/Avatar'
import { Empty } from '../shared/ui/Content'
import { More, SearchField, searchMatches } from '../shared/ui/ListControls'
import { activeRooms, chatTime, lastMessageTime, roomPeer, roomTitle, unreadMessages } from './model'

function RoomLink({ project, room, current, directory, onOpen }: {
  project: Project; room: Room; current?: boolean; directory?: boolean; onOpen: RouteLinkClick
}) {
  const unread = unreadMessages(room)
  const title = roomTitle(project, room)
  const latest = room.messages.at(-1)
  const timestamp = chatTime(latest?.created_at)
  return <a id={(directory ? 'directory-room-' : 'project-room-') + project.id + '/' + room.id}
    className={'room-row' + (current ? ' active' : '')} aria-current={current ? 'page' : undefined}
    href={projectUrl(project, 'rooms/' + room.id)} onClick={onOpen}>
    <Avatar name={title} src={roomPeer(project, room)?.profile_url} group={room.type === 'group'} />
    <span className="room-row-copy"><strong>{title}</strong>{directory && <small className="project-meta">{project.name}</small>}<small>{latest?.content || '아직 메시지가 없어요.'}</small></span>
    <span className="room-row-meta">
      {timestamp && <time dateTime={latest?.created_at}>{timestamp}</time>}
      {unread > 0 && <span className="room-unread" aria-label={`읽지 않은 메시지 ${unread}개`}>{unread > 99 ? '99+' : unread}</span>}
    </span>
  </a>
}

const roomPanePositions = new Map<string, number>()

export function RoomLinks({ project, roomId, onOpen }: { project: Project; roomId?: string; onOpen: RouteLinkClick }) {
  const [query, setQuery] = useListState('rooms-' + project.id + '-query', '')
  const pane = useRef<HTMLDivElement>(null)
  const rooms = activeRooms(project).filter(room => searchMatches(query, roomTitle(project, room)))
    .sort((left, right) => lastMessageTime(right).localeCompare(lastMessageTime(left)))
  useLayoutEffect(() => {
    if (pane.current?.getClientRects().length) pane.current.scrollTop = roomPanePositions.get(project.id) ?? 0
  }, [project.id, roomId])

  return <>
    <SearchField label="채팅방 검색" placeholder="채팅방 또는 팀원 이름으로 찾기" value={query} onChange={next => {
      setQuery(next)
      roomPanePositions.set(project.id, 0)
      if (pane.current) pane.current.scrollTop = 0
    }} />
    <div className="room-links" ref={pane} tabIndex={rooms.length ? 0 : undefined} role="region" aria-label="프로젝트 채팅방"
      onScroll={event => {
        if (event.currentTarget.getClientRects().length) roomPanePositions.set(project.id, event.currentTarget.scrollTop)
      }}>
      {([{ type: 'group', label: '단체 채팅' }, { type: 'direct', label: '1:1 채팅' }]).map(({ type, label }) => {
        const group = rooms.filter(room => room.type === type)
        return group.length > 0 && <section key={type}><h3>{label}</h3>{group.map(room =>
          <RoomLink key={room.id} project={project} room={room} current={room.id === roomId} onOpen={onOpen} />)}</section>
      })}
      {!rooms.length && <Empty>{query.trim() ? '검색 결과가 없어요.' : '채팅방이 없어요.'}</Empty>}
    </div>
  </>
}

export function ChatDirectory({ projects, onOpen }: { projects: Project[]; onOpen: RouteLinkClick }) {
  const [query, setQuery] = useListState('chat-directory-query', '')
  const [limit, setLimit] = useListState('chat-directory-limit', 15)
  const results = projects.flatMap(project => activeRooms(project)
    .filter(room => searchMatches(query, project.name, roomTitle(project, room)))
    .map(room => ({ project, room })))
    .sort((left, right) => lastMessageTime(right.room).localeCompare(lastMessageTime(left.room)))
  const nextRoom = results[limit]
  return <section className="chat-directory" aria-label="전체 채팅">
    <SearchField className="chat-directory-search" label="프로젝트 또는 채팅방 검색" placeholder="프로젝트명, 채팅방 또는 팀원 이름" value={query} onChange={next => {
      setQuery(next)
      setLimit(15)
    }} />
    {results.length ? results.slice(0, limit).map(({ project, room }) =>
      <RoomLink key={project.id + '/' + room.id} project={project} room={room} directory onOpen={onOpen} />) :
      <Empty>{query.trim() ? '검색 결과가 없어요.' : '참여 중인 프로젝트 채팅이 없어요.'}</Empty>}
    {results.length > 15 && <More shown={limit} total={results.length} label="채팅방" nextId={nextRoom && 'directory-room-' + nextRoom.project.id + '/' + nextRoom.room.id} onMore={() => setLimit(value => value + 15)} />}
  </section>
}
