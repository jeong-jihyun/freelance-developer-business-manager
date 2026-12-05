/* 폰 알림 기능을 없애면서 남겨 둔 정리용 서비스 워커: 예전에 등록된 기기에서 스스로 등록을 해제합니다. */
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil(self.registration.unregister())
})
