import type { Notice } from '../data'
import { Icon } from '../shared/ui/Icon'
import './notice-receipt.css'

export function needsReceipt(item: Notice) {
  return Boolean(item.requires_ack && !item.acknowledged)
}

export function NoticeReceipt({ item }: { item: Notice }) {
  if (!item.requires_ack) return null
  const needed = needsReceipt(item)
  return <span className="notice-receipt" data-needed={needed}>
    <Icon name={needed ? 'bell' : 'check'} size={15} />
    {needed ? '읽음 확인 필요' : '읽음 확인 완료'}
  </span>
}
