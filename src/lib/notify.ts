/**
 * 폰 알림 (FR-010) — 앱을 열 때 하루 한 번, 권한을 허용한 기기에서만.
 * 켜짐 여부는 기기마다 다르므로 이 기기(localStorage)에만 저장합니다.
 */
const ENABLED_KEY = 'devbiz-notify-enabled'
const LAST_KEY = 'devbiz-notify-last'
/** 폰 알림으로 보낼 범위: 지난 일 + 오늘부터 7일 */
export const NOTIFY_DAYS = 7
export const NOTIFY_MAX = 3

export type NotifySupport = 'supported' | 'unsupported' | 'ios-browser'

function safeGet(k: string) {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
function safeSet(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k)
    else localStorage.setItem(k, v)
  } catch {
    /* 저장소를 쓸 수 없는 환경 */
  }
}

export function notifySupport(): NotifySupport {
  if (typeof window === 'undefined') return 'unsupported'
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return ios && !standalone ? 'ios-browser' : 'unsupported'
  if (ios && !standalone) return 'ios-browser'
  return 'supported'
}

export const notifyPermission = (): NotificationPermission | 'unsupported' =>
  typeof Notification === 'undefined' ? 'unsupported' : Notification.permission

export const isNotifyEnabled = () => safeGet(ENABLED_KEY) === '1' && notifyPermission() === 'granted'

export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null
  try {
    return await navigator.serviceWorker.register('/sw.js')
  } catch {
    return null
  }
}

/** 권한 요청 → 켜기. 결과 권한을 반환 */
export async function enableNotify(): Promise<NotificationPermission | 'unsupported'> {
  if (notifySupport() !== 'supported') return 'unsupported'
  await registerServiceWorker()
  const p = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission
  safeSet(ENABLED_KEY, p === 'granted' ? '1' : null)
  if (p === 'granted') safeSet(LAST_KEY, null)
  return p
}

export function disableNotify() {
  safeSet(ENABLED_KEY, null)
}

async function show(title: string, body: string, url = '/') {
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await registerServiceWorker())
  const opts = { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: 'devbiz-daily', data: { url } }
  if (reg) await reg.showNotification(title, opts)
  else new Notification(title, opts)
}

export async function sendTestNotify() {
  await show('DevBiz 알림 테스트', '앱을 열 때 이렇게 임박한 일정을 알려 드립니다.')
}

/** 오늘 아직 안 보냈으면 알림을 보내고 true. items 는 날짜순 */
export async function notifyOncePerDay(todayYmd: string, items: { title: string; date: string }[]) {
  if (!isNotifyEnabled() || safeGet(LAST_KEY) === todayYmd || items.length === 0) return false
  safeSet(LAST_KEY, todayYmd)
  const top = items.slice(0, NOTIFY_MAX)
  const more = items.length - top.length
  const body = top.map((x) => `${x.date.slice(5).replace('-', '/')} ${x.title}`).join('\n') + (more > 0 ? `\n외 ${more}건` : '')
  try {
    await show(`다가오는 일정 ${items.length}건`, body)
    return true
  } catch {
    return false
  }
}
