// Atlas Service Worker for Native Web Notifications (§₹0 Cost Rule)

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Handle notification click to focus tab or navigate
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && 'focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

// Optional background push event listener
self.addEventListener('push', (event) => {
  if (!event.data) return;
  try {
    const data = event.data.json();
    const title = data.title || 'Atlas Notification';
    const options = {
      body: data.body || data.subtitle || 'You have a new update in Atlas.',
      icon: '/favicon.svg',
      badge: '/favicon.svg',
      data: {
        url: data.linkUrl || '/'
      }
    };
    event.waitUntil(self.registration.showNotification(title, options));
  } catch {
    const text = event.data.text();
    event.waitUntil(
      self.registration.showNotification('Atlas Update', {
        body: text,
        icon: '/favicon.svg',
        data: { url: '/' }
      })
    );
  }
});
