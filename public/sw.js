const CACHE = "eso-shell-v630";
const CORE = [
  "/manifest.webmanifest",
  "/icon-192.png?v=2",
  "/icon-512.png?v=2",
  "/icon-maskable.png",
  "/apple-touch-icon.png",
  "/icon-32.png",
  "/notification-badge.png",
  "/eso-shield.png",
];
async function storeShell(response) {
  if (
    !response.ok ||
    response.redirected ||
    !response.headers.get("content-type")?.includes("text/html")
  )
    return;
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  const assets = new Set(
    Array.from(html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g), (m) =>
      m[1].replaceAll("&amp;", "&"),
    ),
  );
  if (!assets.size) return;
  await Promise.all(
    Array.from(assets, async (path) => {
      if (!(await cache.match(path))) await cache.add(path);
    }),
  );
  await cache.put("/", response);
}
self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      caches
        .open(CACHE)
        .then((c) => c.addAll(CORE))
        .catch(() => {}),
      fetch("/", { credentials: "omit" })
        .then(storeShell)
        .catch(() => {}),
    ]),
  );
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("eso-shell-") && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      ),
  );
  self.clients.claim();
});
// Never cache user data, audit responses or signed Storage URLs across sessions.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/")
  )
    return;
  // Cache only the public login shell. Offline startup renders a restricted
  // report form for a previously authenticated tab, never a cached dashboard.
  if (
    event.request.mode === "navigate" &&
    (url.pathname === "/" || /^\/c\/[^/]+\/?$/.test(url.pathname))
  ) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (url.pathname === "/" && !url.search)
            event.waitUntil(storeShell(response.clone()).catch(() => {}));
          return response;
        })
        .catch(async () => (await caches.match("/")) || Response.error()),
    );
    return;
  }
  const staticAsset =
    CORE.includes(url.pathname + url.search) ||
    url.pathname.startsWith("/_next/static/");
  if (!staticAsset) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(
            caches
              .open(CACHE)
              .then((c) => c.put(event.request, copy))
              .catch(() => {}),
          );
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        return cached || Response.error();
      }),
  );
});
self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data?.json() || {};
  } catch {
    d = { body: event.data?.text() || "" };
  }
  event.waitUntil(
    self.registration.showNotification(d.title || "ESO Notification", {
      body: d.body || "",
      icon: "/icon-192.png?v=2",
      badge: "/notification-badge.png",
      tag: d.tag || "eso",
      data: { url: d.url || "/" },
      renotify: true,
      vibrate: [180, 80, 180],
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const requested = new URL(
    event.notification.data?.url || "/",
    self.location.origin,
  );
  const url =
    requested.origin === self.location.origin
      ? requested.href
      : self.location.origin + "/";
  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((list) => {
        for (const c of list) {
          if ("focus" in c) {
            c.navigate(url);
            return c.focus();
          }
        }
        return clients.openWindow(url);
      }),
  );
});
