import { api } from './api'

// The CSP enforces Trusted Types; service worker script URLs must go through a policy.
type TTPolicy = { createScriptURL(url: string): unknown }
type TTFactory = { createPolicy(name: string, rules: { createScriptURL(url: string): string }): TTPolicy }

const SW_URL = '/sw.js'
let swPolicy: TTPolicy | undefined

function scriptURL(url: string): string {
  const tt = (window as unknown as { trustedTypes?: TTFactory }).trustedTypes
  if (!tt) return url
  swPolicy ??= tt.createPolicy('selene-sw', {
    createScriptURL(u: string) {
      if (u !== SW_URL) throw new TypeError(`blocked script URL: ${u}`)
      return u
    },
  })
  return swPolicy.createScriptURL(url) as string
}

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(scriptURL(SW_URL), { scope: '/' }).catch((e) => console.warn('SW registration failed', e))
  })
}

export const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + padding).replaceAll('-', '+').replaceAll('_', '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null
  const reg = await navigator.serviceWorker.getRegistration('/')
  return (await reg?.pushManager.getSubscription()) ?? null
}

export async function enablePush(): Promise<'granted' | 'denied' | 'default'> {
  // Must run inside a user gesture (iOS requirement).
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission
  const reg = await navigator.serviceWorker.ready
  const { public_key } = await api.get<{ public_key: string }>('/api/push/vapid-key')
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(public_key) })
  }
  const json = sub.toJSON()
  const ua = encodeURIComponent(navigator.userAgent.slice(0, 200))
  await api.post(`/api/push/subscribe?user_agent=${ua}`, { endpoint: json.endpoint, keys: json.keys })
  return 'granted'
}

export async function disablePush(): Promise<void> {
  const sub = await currentSubscription()
  if (!sub) return
  await api.post('/api/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => undefined)
  await sub.unsubscribe()
}
