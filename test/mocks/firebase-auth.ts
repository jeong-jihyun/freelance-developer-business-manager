// 개발·테스트용 Auth 모의: 항상 데모 사용자로 로그인된 상태
export type User = { uid: string; email: string | null; displayName: string | null }
export type Auth = { languageCode: string | null; currentUser: User | null }
const demo: User = { uid: 'demo-user', email: 'demo@example.com', displayName: '홍길동' }
const auth: Auth = { languageCode: null, currentUser: demo }
const listeners = new Set<(u: User | null) => void>()
export const getAuth = () => auth
export const onAuthStateChanged = (_a: Auth, cb: (u: User | null) => void) => {
  listeners.add(cb)
  setTimeout(() => cb(auth.currentUser), 0)
  return () => listeners.delete(cb)
}
export const getRedirectResult = async () => null
export class GoogleAuthProvider {
  setCustomParameters() {}
}
export const signInWithPopup = async () => {
  auth.currentUser = demo
  listeners.forEach((l) => l(demo))
}
export const signInWithRedirect = signInWithPopup
export const signOut = async () => {
  auth.currentUser = null
  listeners.forEach((l) => l(null))
}
export const reauthenticateWithPopup = async () => ({ user: auth.currentUser })
export const deleteUser = async () => {
  auth.currentUser = null
  listeners.forEach((l) => l(null))
}
