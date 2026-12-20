import { apiRequest, jsonRequest, withWithdrawal } from './client'
import { notificationCategories, type NotificationCategory } from '../notifications/presentation'

export type AccountSettings = {
  hidden_categories: NotificationCategory[]
  unread_only: boolean
  version: number
}

const settingsPath = '/members/me/settings'

function checkedSettings(value: AccountSettings) {
  if (!Number.isSafeInteger(value?.version) || value.version < 0 || typeof value.unread_only !== 'boolean' ||
      !Array.isArray(value.hidden_categories) || value.hidden_categories.some(id => !notificationCategories.some(c => c.id === id))) {
    throw new Error('Invalid notification settings')
  }
  return { hidden_categories: [...new Set(value.hidden_categories)], unread_only: value.unread_only, version: value.version }
}

export async function getSettings(signal: AbortSignal) {
  return checkedSettings(await apiRequest<AccountSettings>(settingsPath, { signal, cache: 'no-store' }))
}

export async function putSettings(settings: AccountSettings) {
  const next = checkedSettings(await apiRequest<AccountSettings>(settingsPath, jsonRequest('PUT', checkedSettings(settings))))
  if (next.version !== settings.version + 1) throw new Error('Invalid notification settings version')
  return next
}

export async function withdrawAccount(memberId: string, onConfirmed?: () => void) {
  if (!memberId.trim() || memberId === '.' || memberId === '..') throw new Error('Invalid member')
  await withWithdrawal(memberId, async () => {
    const result = await apiRequest<null>('/members/' + encodeURIComponent(memberId), { method: 'DELETE' }, 200)
    if (result !== null) throw new Error('Invalid withdrawal response')
  }, onConfirmed)
}
