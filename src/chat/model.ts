// Chat timestamps use the team's clock (Asia/Seoul), the same basis as
// notices, notifications and revision requests, so a message never appears
// on a different day depending on which screen shows it.
const seoulDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
})
const seoulParts = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric',
  weekday: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
})

function partsOf(date: Date) {
  const parts = seoulParts.formatToParts(date)
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? ''
  return {
    year: part('year'), month: part('month'), day: part('day'), weekday: part('weekday'),
    time: `${part('dayPeriod')} ${part('hour')}:${part('minute')}`,
  }
}

// Room-list timestamp: time today, 어제 yesterday, then "12월 25일 (금)".
export function chatTime(value?: string, now = new Date()) {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const day = seoulDay.format(date)
  const today = seoulDay.format(now)
  const yesterday = seoulDay.format(new Date(now.getTime() - 24 * 60 * 60 * 1000))
  const parts = partsOf(date)
  if (day === today) return parts.time
  if (day === yesterday) return '어제'
  const label = `${parts.month}월 ${parts.day}일 (${parts.weekday})`
  return parts.year === partsOf(now).year ? label : `${parts.year}년 ${label}`
}

export function presenceLabel(names: string[]) {
  const shown = names.filter(Boolean)
  if (!shown.length) return ''
  const rest = shown.length - 2
  return `대화 보는 중: ${shown.slice(0, 2).join(', ')}${rest > 0 ? ` 외 ${rest}명` : ''}`
}

// A message the user sent that the server has not echoed back yet. It stays
// visible as its own bubble until the echo arrives, and can be resent or
// discarded when sending fails. `unknown` means the screen was left while it
// was sending, so delivery could not be confirmed either way.
export type OutgoingMessage = {
  id: string
  roomId: string
  text: string
  status: 'sending' | 'failed' | 'unknown'
  sentAt: number
}

// The echo of an own message settles the oldest matching outgoing bubble.
export function settleOutgoing(list: OutgoingMessage[], roomId: string, text: string) {
  const index = list.findIndex(item => item.roomId === roomId && item.text === text)
  return index < 0 ? list : list.filter((_, position) => position !== index)
}

// After reloading history, an `unknown` bubble whose text is already in the
// record (sent just before the screen was left) was in fact delivered.
export function reconcileOutgoing(
  list: OutgoingMessage[], roomId: string, ownMessages: { content: string; created_at: string }[],
) {
  const delivered = ownMessages.map(message => ({ text: message.content, at: new Date(message.created_at).getTime() }))
  return list.filter(item => {
    if (item.roomId !== roomId || item.status !== 'unknown') return true
    const index = delivered.findIndex(message =>
      message.text === item.text && message.at >= item.sentAt - 60_000 && message.at <= item.sentAt + 180_000)
    if (index < 0) return true
    delivered.splice(index, 1)
    return false
  })
}
