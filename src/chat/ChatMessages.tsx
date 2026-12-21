import type { ChatMessage, ChatRoom } from '../api/messaging'
import type { Project } from '../data'
import { formatDateTimeLabel } from '../shared/deadlines'
import type { RouteLinkClick } from '../shared/navigation'
import { Avatar } from '../shared/ui/Avatar'
import { SmartText } from '../shared/ui/SmartText'
import { messageTask } from './actions'
import type { OutgoingMessage } from './model'

export function MessageBubble({ message, room, project, memberId, photo, onRoomLink, onCreateTask }: {
  message: ChatMessage; room: ChatRoom; project: Project; memberId: string; photo: string
  onRoomLink: RouteLinkClick; onCreateTask: (message: ChatMessage, trigger: HTMLButtonElement) => void
}) {
  const own = message.sender_id === memberId
  const name = message.sender?.username || '알 수 없는 발신자'
  const task = messageTask(project, room, message)
  return <div className={'message' + (own ? ' own' : '')}>
    <Avatar name={name} src={own ? photo : message.sender?.profile_url ?? undefined} />
    <div className="message-content">
      <small>{name} · <time dateTime={message.created_at}>{formatDateTimeLabel(message.created_at)}</time></small>
      <p><SmartText text={message.content} /></p>
      {task?.href ? <a className="message-task" id={'linked-task-' + message.id} href={task.href} onClick={onRoomLink}>연결된 할 일 보기</a>
        : task?.initial && <button className="message-task" type="button" onClick={event => onCreateTask(message, event.currentTarget)}>할 일로 만들기</button>}
    </div>
  </div>
}

export function OutgoingBubble({ item, name, photo, connected, resend, discard }: {
  item: OutgoingMessage; name: string; photo: string; connected: boolean
  resend: (item: OutgoingMessage) => void; discard: (item: OutgoingMessage) => void
}) {
  const timestamp = new Date(item.sentAt).toISOString()
  return <div className={'message own outgoing is-' + item.status}>
    <Avatar name={name} src={photo} />
    <div className="message-content">
      <small>{name} · <time dateTime={timestamp}>{formatDateTimeLabel(timestamp)}</time></small>
      <p><SmartText text={item.text} /></p>
      {item.status === 'sending'
        ? <small className="outgoing-status" role="status">보내는 중…</small>
        : <span className="outgoing-status is-failed" role="alert">
          {item.status === 'failed' ? '보내지 못했어요.' : '전송됐는지 확인하지 못했어요. 대화 기록에 없으면 다시 보내 주세요.'}
          <button type="button" disabled={!connected} onClick={() => resend(item)}>재전송</button>
          <button type="button" onClick={() => discard(item)}>삭제</button>
        </span>}
    </div>
  </div>
}
