/* The alert carries no words, so nothing private passes through Apple or Google. */
self.addEventListener('push', e => e.waitUntil(self.registration.showNotification('Coach', { body: 'You have a new message' })));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then(w => w[0] ? w[0].focus() : clients.openWindow('client.html')));
});
