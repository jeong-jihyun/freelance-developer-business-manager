// 개발·테스트용 Firestore 모의: 메모리 저장 + 실시간 구독 (점 경로 업데이트, merge, arrayUnion/Remove 지원)
type Data = Record<string, unknown>
const store = new Map<string, Data>()
const subs = new Set<() => void>()
const notify = () => queueMicrotask(() => subs.forEach((s) => s()))

;(window as unknown as { __mockStore: typeof store }).__mockStore = store

export type Firestore = { mock: true }
export type DocumentData = Data
export type Timestamp = { toDate: () => Date; toMillis: () => number; seconds: number; nanoseconds: number }
type Ref = { path: string; id: string; type: 'doc' }
type ColRef = { path: string; type: 'col' }
type Q = { col: ColRef; filters: [string, string, unknown][] }

const db: Firestore = { mock: true }
export const initializeFirestore = () => db
export const persistentLocalCache = () => ({})
export const persistentMultipleTabManager = () => ({})

let seq = 0
export const collection = (_db: unknown, path: string): ColRef => ({ path, type: 'col' })
export function doc(a: unknown, path?: string, id?: string): Ref {
  if ((a as ColRef).type === 'col') {
    const col = a as ColRef
    const docId = path ?? `mock${Date.now().toString(36)}${seq++}`
    return { path: `${col.path}/${docId}`, id: docId, type: 'doc' }
  }
  const full = id ? `${path}/${id}` : (path as string)
  return { path: full, id: full.split('/').pop() as string, type: 'doc' }
}

const TS = '__ts'
const AU = '__arrayUnion'
const AR = '__arrayRemove'
const now = (): Timestamp => {
  const d = new Date()
  return { toDate: () => d, toMillis: () => d.getTime(), seconds: Math.floor(d.getTime() / 1000), nanoseconds: 0 }
}
export const serverTimestamp = () => ({ [TS]: true })
const DEL = '__delete'
export const deleteField = () => ({ [DEL]: true })
export const arrayUnion = (...v: unknown[]) => ({ [AU]: v })
export const arrayRemove = (...v: unknown[]) => ({ [AR]: v })

const isObj = (v: unknown): v is Data => !!v && typeof v === 'object' && !Array.isArray(v)
function resolve(v: unknown, prev: unknown): unknown {
  if (isObj(v) && v[TS]) return now()
  if (isObj(v) && v[AU]) {
    const arr = Array.isArray(prev) ? [...prev] : []
    for (const x of v[AU] as unknown[]) if (!arr.some((y) => JSON.stringify(y) === JSON.stringify(x))) arr.push(x)
    return arr
  }
  if (isObj(v) && v[AR]) {
    const rm = (v[AR] as unknown[]).map((x) => JSON.stringify(x))
    return (Array.isArray(prev) ? prev : []).filter((y) => !rm.includes(JSON.stringify(y)))
  }
  return v
}
function deepMerge(target: Data, src: Data): Data {
  const out: Data = { ...target }
  for (const [k, v] of Object.entries(src)) {
    if (isObj(v) && v[DEL]) delete out[k]
    else if (isObj(v) && !v[TS] && !v[AU] && !v[AR]) out[k] = deepMerge(isObj(out[k]) ? (out[k] as Data) : {}, v)
    else out[k] = resolve(v, out[k])
  }
  return out
}
function resolveAll(src: Data): Data {
  return deepMerge({}, src)
}

export async function setDoc(ref: Ref, data: Data, opts?: { merge?: boolean }) {
  const prev = store.get(ref.path)
  store.set(ref.path, opts?.merge && prev ? deepMerge(prev, data) : resolveAll(data))
  notify()
}
export async function updateDoc(ref: Ref, data: Data) {
  const prev = store.get(ref.path)
  if (!prev) throw Object.assign(new Error('not found'), { code: 'not-found' })
  const next = { ...prev }
  for (const [k, v] of Object.entries(data)) {
    const parts = k.split('.')
    let cur: Data = next
    for (const p of parts.slice(0, -1)) {
      cur[p] = isObj(cur[p]) ? { ...(cur[p] as Data) } : {}
      cur = cur[p] as Data
    }
    const last = parts[parts.length - 1]
    cur[last] = resolve(v, cur[last])
  }
  store.set(ref.path, next)
  notify()
}
export async function deleteDoc(ref: Ref) {
  store.delete(ref.path)
  notify()
}

/** 값 복사 (Timestamp 객체는 그대로 공유) */
function clone(v: unknown): Data {
  if (Array.isArray(v)) return v.map((x) => (isObj(x) || Array.isArray(x) ? clone(x) : x)) as unknown as Data
  if (isObj(v) && 'toMillis' in v) return v
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, isObj(x) || Array.isArray(x) ? clone(x) : x]))
  return v as Data
}

const snapDoc = (path: string) => {
  const data = store.get(path)
  return {
    id: path.split('/').pop() as string,
    ref: { path, id: path.split('/').pop() as string, type: 'doc' as const },
    exists: () => !!data,
    data: () => (data ? clone(data) : undefined),
    get: (k: string) => data?.[k],
  }
}
export const getDoc = async (ref: Ref) => snapDoc(ref.path)
export const getDocFromServer = getDoc

const inCol = (colPath: string) =>
  [...store.keys()].filter((p) => p.startsWith(colPath + '/') && p.slice(colPath.length + 1).split('/').length === 1)

export const where = (f: string, op: string, v: unknown): [string, string, unknown] => [f, op, v]
export const query = (col: ColRef, ...filters: [string, string, unknown][]): Q => ({ col, filters })
function run(q: Q | ColRef) {
  const col = 'col' in q ? q.col : q
  const filters = 'filters' in q ? q.filters : []
  const docs = inCol(col.path)
    .map(snapDoc)
    .filter((d) =>
      filters.every(([f, op, v]) => {
        const x = d.data()?.[f] as string | number | undefined
        if (op === '==') return x === v
        if (x === undefined) return false
        if (op === '>=') return x >= (v as typeof x)
        if (op === '<=') return x <= (v as typeof x)
        if (op === '>') return x > (v as typeof x)
        if (op === '<') return x < (v as typeof x)
        return false
      }),
    )
  return { docs, forEach: (cb: (d: ReturnType<typeof snapDoc>) => void) => docs.forEach(cb), size: docs.length }
}
export const getDocs = async (q: Q | ColRef) => run(q)

export function onSnapshot(target: Ref | ColRef | Q, next: (s: unknown) => void) {
  const emit = () => {
    if ('type' in target && target.type === 'doc') next(snapDoc(target.path))
    else next(run(target as ColRef | Q))
  }
  subs.add(emit)
  queueMicrotask(emit)
  return () => subs.delete(emit)
}

export function writeBatch() {
  const ops: (() => Promise<void>)[] = []
  return {
    delete: (ref: Ref) => ops.push(() => deleteDoc(ref)),
    set: (ref: Ref, d: Data, o?: { merge?: boolean }) => ops.push(() => setDoc(ref, d, o)),
    update: (ref: Ref, d: Data) => ops.push(() => updateDoc(ref, d)),
    commit: async () => {
      for (const op of ops) await op()
    },
  }
}
