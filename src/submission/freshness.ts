// Revalidate on an activity hint or when the user returns. The visible-only
// interval also covers changes for which this member receives no notification.
export function observeVisibleRefresh(refresh: () => void, browser = window, doc = document) {
  const check = () => { if (doc.visibilityState === 'visible') refresh() }
  browser.addEventListener('teampling:activity', check)
  browser.addEventListener('focus', check)
  doc.addEventListener('visibilitychange', check)
  const timer = browser.setInterval(check, 25_000)
  return () => {
    browser.removeEventListener('teampling:activity', check)
    browser.removeEventListener('focus', check)
    doc.removeEventListener('visibilitychange', check)
    browser.clearInterval(timer)
  }
}
