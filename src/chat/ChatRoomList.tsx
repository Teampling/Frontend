import type { Dispatch, SetStateAction } from 'react'
import type { ChatRoom } from '../api/messaging'
import type { Project } from '../data'
import { projectUrl, type RouteLinkClick } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import { Empty, Heading } from '../shared/ui/Content'
import { readFields } from '../shared/ui/FormFields'
import { LoadingSkeleton } from '../shared/ui/LoadingSkeleton'
import { SearchField, searchMatches } from '../shared/ui/ListControls'
import { RoomLink, roomTitle } from './RoomLists'

type Props = {
  project: Project; memberId: string; roomId?: string; onRoomLink: RouteLinkClick
  rooms: ChatRoom[]; loading: boolean; failed: boolean
  query: string; setQuery: (query: string) => void
  direct: { creating: boolean; setCreating: Dispatch<SetStateAction<boolean>>; acting: boolean; openDirect: (peer: string) => void }
}

export function ChatRoomList({ project, memberId, roomId, onRoomLink, rooms, loading, failed, query, setQuery, direct }: Props) {
  const { creating, setCreating, acting, openDirect } = direct
  const peers = projectMembers(project).filter(item => item.id !== memberId)
  const matches = rooms.filter(item => searchMatches(query, roomTitle(item, memberId, project), item.last_message?.content ?? ''))
  return <section className="room-list">
    <Heading title="채팅방"><button type="button" aria-expanded={creating} onClick={() => setCreating(current => !current)}>{creating ? '닫기' : '1:1 채팅 열기'}</button></Heading>
    {creating && (peers.length > 0 ? <form className="edit-form" onSubmit={event => {
      const id = readFields(event)('peer')
      if (id) openDirect(id)
    }}>
      <label>대화 상대<select name="peer" required defaultValue=""><option value="" disabled>팀원 선택</option>
        {peers.map(peer => <option key={peer.id} value={peer.id}>{peer.username}</option>)}
      </select></label>
      <button className="primary" disabled={acting}>대화 열기</button>
    </form> : <Empty action={<a href={projectUrl(project, 'members')}>팀원 보기</a>}>아직 다른 팀원이 없어요. 팀원이 참여하면 1:1 채팅을 열 수 있어요.</Empty>)}
    <SearchField label="채팅방 검색" placeholder="채팅방, 팀원 이름, 마지막 메시지로 찾기" value={query} onChange={setQuery} />
    {query.trim() && <p className="muted" role="status">검색 결과 {matches.length}개</p>}
    <div className="room-links" role="region" tabIndex={matches.length ? 0 : undefined} aria-label="프로젝트 채팅방">
      {loading && !rooms.length && <LoadingSkeleton label="채팅방을 불러오는 중이에요." />}
      {!loading && !failed && !matches.length && (query.trim()
        ? <Empty action={<button type="button" onClick={() => setQuery('')}>검색 지우기</button>}>검색 결과가 없어요.</Empty>
        : <Empty action={peers.length > 0
          ? <button type="button" onClick={() => setCreating(true)}>1:1 채팅 열기</button>
          : <a href={projectUrl(project, 'members')}>팀원 보기</a>}>
          채팅방이 없어요. {peers.length > 0 ? '팀원과 1:1 채팅을 열어 보세요.' : '팀원이 참여하면 1:1 채팅을 열 수 있어요.'}
        </Empty>)}
      {(['group', 'direct'] as const).map(type => {
        const group = matches.filter(item => item.type === type)
        return group.length > 0 && <section key={type}><h3>{type === 'group' ? '단체 채팅' : '1:1 채팅'}</h3>{group.map(item =>
          <RoomLink key={item.id} project={project} room={item} current={item.id === roomId} onOpen={onRoomLink} />)}</section>
      })}
    </div>
  </section>
}
