/*
 * Push notifications and Share to Todo, loaded into the app's service worker (vite.config.ts: workbox.importScripts).
 * For pushes, the browser has already decrypted the message (see src/lib/webpush.ts); it holds
 * the task's title, a short line and the task id.
 */
self.addEventListener('push', (event) => {
  let msg = {};
  try {
    msg = event.data ? event.data.json() : {};
  } catch {
    // not ours or malformed: still show something, as browsers expect for every push
  }
  event.waitUntil(
    self.registration.showNotification(msg.title || 'Reminder', {
      body: msg.body || '',
      // the same tag as the app's own notification for this task, so the two never both show
      tag: msg.task || msg.tag || undefined,
      icon: '/pwa-192x192.png',
      // Android's status bar uses only the badge's shape, so it must be white on transparent
      badge: '/badge-96.png',
      data: { task: msg.task || null },
      // must match NOTIFICATION_ACTIONS in src/lib/notify.ts; notes can't be completed
      actions: msg.task
        ? [...(msg.note ? [] : [{ action: 'done', title: 'Done' }]), { action: 'snooze', title: 'Snooze 1 hour' }]
        : [],
    }),
  );
});

// tapping a notification opens the app at that task. Its Done and Snooze buttons are carried out
// by the app (this worker can't decrypt tasks): by an open window, or by one opened for it.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const task = event.notification.data && event.notification.data.task;
  const action = event.action === 'done' || event.action === 'snooze' ? event.action : null;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (action && task) {
        if (open) open.postMessage({ type: 'task-action', action, task });
        else await self.clients.openWindow(`/?act=${action}&task=${encodeURIComponent(task)}`);
      } else if (open) {
        await open.focus();
        if (task) open.postMessage({ type: 'open-task', task });
      } else {
        await self.clients.openWindow(task ? `/?task=${encodeURIComponent(task)}` : '/');
      }
    })(),
  );
});

/*
 * Share to Todo (src/lib/share.ts). The manifest's share_target posts shared links, text and
 * files to /share-target. Answer with a redirect that opens the app, then hand the shared item
 * to the page once it asks for it. It stays in memory: nothing is written to storage unencrypted.
 */
const shareReady = [];
let shareWaiter = null;
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'share-ready' && event.source) {
    if (shareWaiter) {
      shareWaiter(event.source);
      shareWaiter = null;
    } else shareReady.push(event.source);
  }
});
const nextShareClient = () =>
  shareReady.length
    ? Promise.resolve(shareReady.shift())
    : new Promise((resolve) => {
        shareWaiter = resolve;
        setTimeout(() => resolve(null), 60_000); // the page never asked (closed straight away)
      });

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.pathname !== '/share-target') return;
  // start reading before answering: once the browser follows the redirect, it may drop the body
  const reading = event.request.formData();
  event.respondWith(Response.redirect('/?share=1', 303));
  event.waitUntil(
    (async () => {
      const client = await nextShareClient();
      if (!client) return;
      try {
        const form = await reading;
        const text = (name) => (typeof form.get(name) === 'string' ? form.get(name) : '');
        const files = form.getAll('files').filter((f) => typeof f !== 'string' && f.size > 0);
        client.postMessage({ type: 'share', title: text('title'), text: text('text'), url: text('url'), files });
      } catch (e) {
        console.warn('Share could not be read', e);
        client.postMessage({ type: 'share-failed' });
      }
    })(),
  );
});
