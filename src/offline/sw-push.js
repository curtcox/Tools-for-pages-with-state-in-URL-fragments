/* Opt-in classic worker script: importScripts it after sw-core.js.
   It holds no credentials and never contacts devicebasedauth.org or a service.
   Notifications are text only; a click opens the app at its scope root and hands
   over only the topic name and message id, never message content or a message URL. */
(() => {
  const options = self.FragmentKitPushConfig ?? {};
  const mode = options.notification ?? 'generic';
  if (!['generic', 'text'].includes(mode)) throw new Error('Invalid push notification mode.');
  const appName = typeof options.appName === 'string' ? options.appName.slice(0, 64) : '';
  const MAX_PAYLOAD = 4096, OPEN = 'fragment-kit-push-open', PENDING = 'fragment-kit-push-pending';
  const ID = /^[A-Za-z0-9_-]{1,64}$/;
  const TOPIC = /^@[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/[A-Za-z0-9_-]{1,64}$/;
  // Control and bidirectional-override characters are removed so text cannot disguise itself.
  const clean = (value, max) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/g, ' ').trim().slice(0, max) : '';
  const pending = [];
  function parse(data) {
    try {
      const bytes = data?.arrayBuffer?.();
      if (!bytes || bytes.byteLength > MAX_PAYLOAD) return null;
      const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (!value || typeof value !== 'object' || Array.isArray(value) || !ID.test(value.id ?? '') || !TOPIC.test(value.topic ?? '')) return null;
      return value;
    } catch { return null; }
  }
  self.addEventListener('push', event => {
    const message = parse(event.data);
    const title = !message ? (appName || 'New message') : mode === 'text' ? (clean(message.title, 120) || clean(message.topic, 120)) : `New message in ${clean(message.topic, 120)}`;
    const body = message && mode === 'text' ? clean(message.message, 240) : '';
    // No icon, image, badge, actions or URL from the message.
    event.waitUntil(self.registration.showNotification(title, { body, tag: message ? message.id : 'fragment-kit-push', data: message ? { id: message.id, topic: message.topic } : null }));
  });
  self.addEventListener('notificationclick', event => {
    event.notification.close();
    const data = event.notification.data;
    const handover = data && ID.test(data.id ?? '') && TOPIC.test(data.topic ?? '') ? { type: OPEN, id: data.id, topic: data.topic } : null;
    const scope = self.registration.scope;
    event.waitUntil((async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = windows.find(client => client.url.startsWith(scope));
      if (existing) { await existing.focus?.(); if (handover) existing.postMessage(handover); return; }
      if (handover) { pending.push(handover); if (pending.length > 16) pending.shift(); }
      await self.clients.openWindow(scope);
    })());
  });
  self.addEventListener('message', event => {
    if (event.data?.type !== PENDING) return;
    const items = pending.splice(0);
    for (const item of items) event.source?.postMessage(item);
  });
})();
