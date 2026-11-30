const CACHE_NAME = "paynote-shell-v33";
const APP_SHELL = ["./", "./index.html", "./manifest.webmanifest", "./favicon.ico", "./paynote-logo.png"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("push", event => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (_) {
    payload = { body: event.data ? event.data.text() : "" };
  }

  const title = payload.title || "Nieuwe kost ontvangen";
  const options = {
    body: payload.body || "Er is een nieuwe kost toegevoegd.",
    icon: "./paynote-logo.png",
    badge: "./favicon.ico",
    data: {
      url: payload.url || "./",
      expenseId: payload.expenseId || null
    },
    tag: payload.tag || (payload.expenseId ? "expense-" + payload.expenseId : "new-expense")
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const scope = new URL(self.registration.scope);
  let destination = scope;
  try {
    const url = new URL(event.notification.data?.url || "./", scope);
    if (url.origin === scope.origin && url.pathname === scope.pathname) destination = url;
  } catch {
    // Keep the app's home page as fallback.
  }
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(async windowClients => {
      for (const client of windowClients) {
        const url = new URL(client.url);
        if (url.origin !== scope.origin || url.pathname !== scope.pathname) continue;
        if (destination.searchParams.has("view")) {
          client.postMessage({ type: "paynote-open-link", url: destination.href });
        }
        return client.focus();
      }
      return clients.openWindow(destination.href);
    })
  );
});
