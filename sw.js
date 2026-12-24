self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('push', e => {
  let data = {}
  try { data = e.data.json() } catch { data = { title: 'Aura Reader', body: e.data ? e.data.text() : '' } }
  e.waitUntil(self.registration.showNotification(data.title || 'Aura Reader', {
    body: data.body || '',
    icon: '/icon-notif.png',
    badge: '/icon-notif.png',
    vibrate: [80, 40, 80],
    data: { url: data.url || '/' }
  }))
})
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const url = (e.notification.data && e.notification.data.url) || '/'
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) { c.navigate(url); return c.focus() } }
    return clients.openWindow(url)
  }))
})
