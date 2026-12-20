/* Service Worker для «Часов Судного Дня».
 *
 * Задача: офлайн-работа приложения (PWA). Кэширует оболочку приложения
 * (index.html, манифест, иконки), а запросы к новостным API пропускает
 * напрямую в сеть и не кэширует.
 *
 * Раньше в этом файле лежала устаревшая копия функции fetchLiveNews,
 * которая дублировала логику из index.html и никогда не вызывалась.
 */

const CACHE_NAME = 'doomsday-clock-v18';

// Оболочка приложения, доступная офлайн.
const APP_SHELL = [
  './',
  './index.html',
  './model.js',
  './manifest.json'
];

// Установка: кладём оболочку в кэш и сразу активируем новую версию.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

// Активация: удаляем устаревшие версии кэша и берём управление страницей.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

// Перехват сетевых запросов.
self.addEventListener('fetch', (event) => {
  const request = event.request;

  // Кэшируем и обрабатываем только GET-запросы.
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Запросы к сторонним доменам (новостные API, шрифты) — только сеть,
  // без кэширования, чтобы всегда получать свежие данные.
  if (url.origin !== self.location.origin) return;

  // Навигация по страницам: сначала сеть (свежая версия), при офлайне — кэш.
  // В кэш кладём только успешный ответ (response.ok), иначе ошибка сети/сервера
  // (404, 502, 503…) могла бы навсегда заменить офлайн-оболочку.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
            return response;
          }
          return caches.match('./index.html')
            .then((cached) => cached || caches.match('./'))
            .then((cached) => cached || response);
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./')))
    );
    return;
  }

  // Остальные локальные ресурсы: сначала кэш, затем сеть (с докэшированием).
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
