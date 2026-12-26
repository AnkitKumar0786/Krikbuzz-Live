// Vite injects the production bundle paths and version. Never cache API traffic.
const version = "krikbuzz-shell-" + __BUILD__;
const assets = __ASSETS__;
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(version).then((cache) => cache.addAll(assets)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith("krikbuzz-shell-") && key !== version)
          await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (
    req.method !== "GET" ||
    url.origin !== self.location.origin ||
    req.headers.has("Authorization")
  )
    return;
  const path =
    req.mode === "navigate" && url.pathname === "/"
      ? "/index.html"
      : url.pathname;
  if (!assets.includes(path)) return;
  event.respondWith(
    caches
      .open(version)
      .then(async (cache) => (await cache.match(path)) || fetch(req)),
  );
});
self.addEventListener("push", (event) => {
  // DevTools may send a text or empty push, with no wicket sequence.
  let data;
  try {
    data = event.data?.json();
  } catch {}
  const wicket =
    Number.isSafeInteger(data?.seq) &&
    typeof data.title === "string" &&
    typeof data.body === "string";
  const kind = wicket
    ? "Wicket #" + data.seq
    : data?.test
      ? "Server test"
      : "Browser push test";
  const title = wicket ? data.title : "Krikbuzz Live · " + kind;
  const body = wicket
    ? data.body
    : "Push reached this browser. No wicket was recorded.";
  event.waitUntil(
    (async () => {
      let text;
      try {
        await self.registration.showNotification(title, {
          body,
          icon: "/icon-192.png",
          tag: wicket
            ? "krikbuzz-demo-" + data.seq
            : "krikbuzz-test-" + Date.now(),
          data: { seq: wicket ? data.seq : null },
        });
        text = kind + " reached the worker. Browser accepted display.";
      } catch (e) {
        text =
          kind +
          " reached the worker but display failed (" +
          e.name +
          "). " +
          (e.message || "Check site permissions.");
      }
      for (const page of await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      }))
        page.postMessage({ type: "push-receipt", text });
    })(),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const page = windows.find((w) => new URL(w.url).pathname === "/");
      if (page) {
        page.postMessage({ type: "show-scorecard" });
        if (!page.focused) await page.focus().catch(() => {});
        return;
      }
      await self.clients.openWindow("/?view=scorecard");
    })(),
  );
});
