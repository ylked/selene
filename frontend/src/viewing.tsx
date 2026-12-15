import { createContext, useContext } from 'react'
import type { ShareReceived } from './api'

/** Whose cycle the tracking pages show: your own (subject null) or someone who shared theirs with you. */
export type Viewing = {
  subject: ShareReceived | null
  received: ShareReceived[]
  setViewing: (ownerId: string | null) => void
}

export const ViewingContext = createContext<Viewing>({ subject: null, received: [], setViewing: () => undefined })
export const useViewing = () => useContext(ViewingContext)
/** Owner id to pass as `?of=` on read endpoints, undefined for your own data. */
export const useOf = () => useContext(ViewingContext).subject?.owner_id

const KEY = 'selene.viewing'
const INVITE_KEY = 'selene.invite'

export function storedViewing(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function storeViewing(ownerId: string | null) {
  try {
    localStorage.setItem(KEY, ownerId ?? 'me')
  } catch {
    /* private mode */
  }
}

/** Remembered choice when still valid; someone who doesn't track their own cycle sees the first shared one. */
export function pickSubject(received: ShareReceived[], stored: string | null, tracksCycle: boolean): ShareReceived | null {
  const match = received.find((r) => r.owner_id === stored)
  if (match) return match
  if (!tracksCycle) return received[0] ?? null
  return null
}

export function withOf(path: string, of: string | undefined): string {
  if (!of) return path
  return `${path}${path.includes('?') ? '&' : '?'}of=${encodeURIComponent(of)}`
}

/** Invite links carry the token in the URL fragment (never sent to the server or written to logs).
 *  It is kept in sessionStorage so it survives the sign-in round trip. */
export function captureInvite(): void {
  if (location.pathname !== '/share' || location.hash.length < 2) return
  try {
    sessionStorage.setItem(INVITE_KEY, location.hash.slice(1))
  } catch {
    /* ignore */
  }
  history.replaceState(null, '', '/share')
}

export function pendingInvite(): string | null {
  try {
    return sessionStorage.getItem(INVITE_KEY)
  } catch {
    return null
  }
}

export function clearInvite() {
  try {
    sessionStorage.removeItem(INVITE_KEY)
  } catch {
    /* ignore */
  }
}

export const inviteLink = (token: string) => `${location.origin}/share#${token}`
