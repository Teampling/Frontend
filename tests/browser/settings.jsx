import { createRoot } from 'react-dom/client'
import { AccountSettings } from '../../src/profile/AccountSettings'
import '../../src/styles.css'

window.fixtureMember = { member: { id: 'settings-fixture' } }
const $ = selector => document.querySelector(selector)
const notice = () => $('input[value=notice]')
const unread = () => $('input[name=unread_only]')
const save = () => $('form button')
const check = (ok, why) => { if (!ok) throw Error(why) }
async function until(test, why) {
  for (let i = 0; i < 100; i++) {
    if (test()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw Error(why)
}

const changed = 'teampling:notification-settings'
const ok = data => Response.json({ data })
const initial = { version: 0, hidden_categories: [], unread_only: false }
const put = Promise.withResolvers(), peerRead = Promise.withResolvers()
const writes = [], errors = []
let reads = 0, invalidations = 0, dirty = false
window.addEventListener(changed, () => invalidations++)
window.addEventListener('error', event => errors.push(event.message))
window.addEventListener('unhandledrejection', event => errors.push(String(event.reason)))
window.fetch = async (url, init = {}) => {
  const method = init.method ?? 'GET'
  if (url === '/api/members/me/settings') {
    if (method === 'GET') {
      reads++
      if (reads === 1) return ok(initial)
      if (reads === 2) return peerRead.promise
    }
    if (method === 'PUT') {
      writes.push(JSON.parse(init.body))
      if (writes.length === 1) return put.promise
      if (writes.length === 2) return ok({ ...writes[1], version: 3 })
    }
  }
  errors.push(`${method} ${url}`)
  return Response.json({}, { status: 500 })
}

async function verify() {
  createRoot($('#root')).render(<AccountSettings onDirty={value => { dirty = value }} />)
  await until(() => notice()?.checked && !unread().checked && save().disabled, 'initial settings')
  unread().click()
  await until(() => dirty && !save().disabled, 'draft ready')
  save().click()
  await until(() => writes.length === 1 && unread().disabled, 'pending save')
  check(writes[0].version === 0 && writes[0].unread_only && !writes[0].hidden_categories.length, 'initial payload')

  // The server committed v1, but a peer saved v2 before our PUT response arrived.
  window.dispatchEvent(new StorageEvent('storage', { key: changed, newValue: '1' }))
  await until(() => reads === 2, 'peer invalidation did not start a read during PUT')
  put.resolve(ok({ ...writes[0], version: 1 }))
  await until(() => !dirty && !unread().disabled && $('[role=status]')?.textContent.includes('저장했어요'), 'accepted v1')
  check(invalidations === 1 && save().disabled && unread().checked && notice().checked, 'save did not publish v1')
  peerRead.resolve(ok({ version: 2, hidden_categories: ['notice'], unread_only: false }))
  await until(() => !notice().checked && !unread().checked, 'late peer v2 was lost after accepted v1')
  check(!dirty && save().disabled && !$('[role=alert]'), 'peer update should keep a clean editor')

  unread().click()
  await until(() => dirty && !save().disabled, 'edit peer settings')
  save().click()
  await until(() => !dirty && invalidations === 2, 'save after peer update')
  check(writes[1].version === 2 && writes[1].unread_only && writes[1].hidden_categories.join() === 'notice', 'stale write base')
  check(reads === 2 && writes.length === 2 && !errors.length, errors.join(';') || 'unexpected settings requests')
  parent.report('PASS', JSON.stringify({ width: innerWidth, reads, puts: writes.length, invalidations }))
}
verify().catch(error => parent.report('FAIL', `${error.message} ${errors.join(';')}`))
