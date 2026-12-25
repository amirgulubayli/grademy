// No fetch interception, credentials or cached study data. All work is read after sign-in.
self.addEventListener('push', (event) => {
  event.waitUntil(self.registration.showNotification('grademy', {
    body: 'Your study check-in is ready.',
    tag: 'study-check-in',
    icon: '/grademy.svg',
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow(new URL('/app?from=checkin#progress', self.location.origin).href))
})
