const CACHE = "mahjong-v9";
const APP_SHELL = "/mahjong/";

const TILE_FACES = [
  "Back.svg",
  "Chun.svg",
  "Flower1.svg",
  "Flower2.svg",
  "Flower3.svg",
  "Flower4.svg",
  "Haku.svg",
  "Hatsu.svg",
  "Man1.svg",
  "Man2.svg",
  "Man3.svg",
  "Man4.svg",
  "Man5.svg",
  "Man6.svg",
  "Man7.svg",
  "Man8.svg",
  "Man9.svg",
  "Nan.svg",
  "Pei.svg",
  "Pin1.svg",
  "Pin2.svg",
  "Pin3.svg",
  "Pin4.svg",
  "Pin5.svg",
  "Pin6.svg",
  "Pin7.svg",
  "Pin8.svg",
  "Pin9.svg",
  "Season1.svg",
  "Season2.svg",
  "Season3.svg",
  "Season4.svg",
  "Shaa.svg",
  "Sou1.svg",
  "Sou2.svg",
  "Sou3.svg",
  "Sou4.svg",
  "Sou5.svg",
  "Sou6.svg",
  "Sou7.svg",
  "Sou8.svg",
  "Sou9.svg",
  "Ton.svg",
];

const FONT_FILES = [
  "silkscreen-400.woff2",
  "silkscreen-700.woff2",
  "notoserifsc.woff2",
  "mashanzheng-400.woff2",
];

const SOUND_FILES = ["discard.m4a", "click.m4a"];

const BUILD_ASSETS = [];

const PRECACHE = [
  APP_SHELL,
  "/manifest.webmanifest?v=3",
  "/favicon.svg?v=3",
  "/icon-192.png?v=3",
  "/icon-512.png?v=3",
  "/apple-touch-icon.png?v=3",
  "/fonts/fonts.css",
  ...TILE_FACES.map((f) => `/tiles/${f}`),
  ...FONT_FILES.map((f) => `/fonts/${f}`),
  ...SOUND_FILES.map((f) => `/sounds/${f}`),
  ...BUILD_ASSETS,
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("mahjong-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // The vanity domain also hosts unrelated pages; only app navigations use its offline shell.
  if (request.mode === "navigate") {
    const isAppPath = url.pathname === "/mahjong" || url.pathname.startsWith("/mahjong/");
    if (!isAppPath && self.location.hostname === "fledor.com") return;
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (!response.ok) throw new Error(`Navigation failed: ${response.status}`);
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(APP_SHELL, copy)));
          return response;
        })
        .catch(() => caches.open(CACHE).then((cache) => cache.match(APP_SHELL, { ignoreVary: true }))),
    );
    return;
  }

  // Revalidate install metadata so future icon URLs reach existing installations.
  if (url.pathname === "/manifest.webmanifest") {
    event.respondWith(
      fetch(request, { cache: "no-cache" })
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
          }
          return response;
        })
        .catch(() => caches.match(request, { ignoreVary: true })),
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreVary: true }).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
