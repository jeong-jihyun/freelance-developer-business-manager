/**
 * 메일 요청 정리 (FR-007) — 규칙 기반 추출
 * 외부로 보내지 않고 기기 안에서만 처리합니다. 결과는 '추출 후보'이며 사용자가 원문과 대조해 고친 뒤 확정합니다.
 */
import { toYMD, type YMD } from './dates'

export const MAIL_BODY_MAX = 20_000
export const MAIL_TITLE_MAX = 60
export const MAIL_SUMMARY_MAX = 300
export const MAIL_DOC_MAX = 80
export const MAIL_DOCS_MAX = 12

export type DueCandidate = { date: YMD; text: string; score: number }

export type MailExtraction = {
  title: string
  summary: string
  due?: YMD
  /** 찾은 날짜 후보 (마감 표현이 붙은 순 → 이른 순) */
  dueCandidates: DueCandidate[]
  docs: string[]
  /** 원문에서 찾은 민감정보 종류 (결과에는 *** 로 가림) */
  sensitive: string[]
}

/* ---------- 민감정보 ---------- */

const SENSITIVE: { label: string; re: RegExp }[] = [
  { label: '주민등록번호', re: /\b\d{6}\s?-\s?[1-4]\d{6}\b/g },
  { label: '전화번호', re: /\b01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b/g },
  { label: '계좌번호', re: /\b\d{2,6}-\d{2,6}-\d{2,8}(?:-\d{1,6})?\b/g },
  { label: '이메일 주소', re: /[\w.+-]+@[\w-]+\.[\w.-]+/g },
]

/** 민감정보를 *** 로 가림 */
export function maskSensitive(s: string) {
  let out = s
  for (const { re } of SENSITIVE) out = out.replace(re, '***')
  return out
}

/** 찾은 민감정보 종류 (앞 패턴에 걸린 부분은 가린 뒤 다음 패턴을 검사) */
export function findSensitive(s: string) {
  const found: string[] = []
  let rest = s
  for (const { label, re } of SENSITIVE) {
    re.lastIndex = 0
    if (re.test(rest)) found.push(label)
    re.lastIndex = 0
    rest = rest.replace(re, '***')
  }
  return found
}

/* ---------- 날짜 ---------- */

const WEEKDAY: Record<string, number> = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 }
const DUE_HINT = /^\s*(?:\([월화수목금토일]\)|[월화수목금토일]요일)?\s*(?:[0-9]{1,2}시(?:\s*[0-9]{1,2}분)?|오전|오후|중|중으로|내|내로|이내)?\s*(?:까지|마감|전까지|이전|기한|due)/i
const DUE_BEFORE = /(?:마감|기한|기일|due|deadline|까지는?)\s*[:：]?\s*$/i

function valid(y: number, m: number, d: number) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  const dt = new Date(y, m - 1, d)
  return dt.getMonth() === m - 1 ? dt : null
}

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

/** 연도 없는 날짜: 오늘보다 60일 넘게 지난 날짜면 내년으로 봅니다 */
function inferYear(m: number, d: number, today: Date) {
  const thisYear = valid(today.getFullYear(), m, d)
  if (thisYear && thisYear.getTime() >= addDays(today, -60).getTime()) return thisYear
  return valid(today.getFullYear() + 1, m, d)
}

function nextWeekday(today: Date, wd: number, weekOffset: 0 | 1 | null) {
  const cur = today.getDay()
  if (weekOffset === null) {
    // "금요일까지": 오늘 이후 가장 가까운 그 요일 (오늘 포함)
    return addDays(today, (wd - cur + 7) % 7)
  }
  // 이번 주/다음 주: 월요일 시작 주 기준
  const monday = addDays(today, -((cur + 6) % 7))
  return addDays(monday, ((wd + 6) % 7) + weekOffset * 7)
}

type Raw = { date: Date | null; index: number; length: number }

function scanDates(text: string, today: Date): Raw[] {
  const out: Raw[] = []
  const push = (m: RegExpExecArray, date: Date | null) => out.push({ date, index: m.index, length: m[0].length })
  let m: RegExpExecArray | null

  const full = /(20\d{2})\s*(?:[-./]|년)\s*(\d{1,2})\s*(?:[-./]|월)\s*(\d{1,2})\s*일?/g
  while ((m = full.exec(text))) push(m, valid(+m[1], +m[2], +m[3]))

  const korean = /(?<![\d.])(\d{1,2})\s*월\s*(\d{1,2})\s*일/g
  while ((m = korean.exec(text))) push(m, inferYear(+m[1], +m[2], today))

  // 12/10, 12.10 (뒤에 숫자·단위가 이어지면 날짜로 보지 않음)
  const short = /(?<![\d./-])(\d{1,2})\s*[/.]\s*(\d{1,2})(?![\d./%]|\s*(?:MB|GB|KB|버전|ver|%))(\s*\([월화수목금토일]\))?/gi
  while ((m = short.exec(text))) push(m, inferYear(+m[1], +m[2], today))

  const rel: [RegExp, (mm: RegExpExecArray) => Date | null][] = [
    [/오늘/g, () => today],
    [/내일/g, () => addDays(today, 1)],
    [/모레/g, () => addDays(today, 2)],
    [
      /(이번\s*주|금주|다음\s*주|차주)\s*([월화수목금토일])요일/g,
      (mm) => nextWeekday(today, WEEKDAY[mm[2]], /다음|차주/.test(mm[1]) ? 1 : 0),
    ],
    [/(?<![주\s]\s?)(?<!주)([월화수목금토일])요일\s*까지/g, (mm) => nextWeekday(today, WEEKDAY[mm[1]], null)],
    [
      /(이번\s*달|금월|이달)\s*(말|말일)/g,
      () => new Date(today.getFullYear(), today.getMonth() + 1, 0),
    ],
    [
      /(다음\s*달|익월|차월)\s*(?:(\d{1,2})\s*일|(말|말일))/g,
      (mm) =>
        mm[2]
          ? valid(today.getFullYear() + (today.getMonth() === 11 ? 1 : 0), ((today.getMonth() + 1) % 12) + 1, +mm[2])
          : new Date(today.getFullYear(), today.getMonth() + 2, 0),
    ],
  ]
  for (const [re, f] of rel) while ((m = re.exec(text))) push(m, f(m))

  // 겹치는 후보는 먼저(긴) 찾은 것만
  out.sort((a, b) => a.index - b.index || b.length - a.length)
  const kept: Raw[] = []
  for (const r of out) {
    const last = kept[kept.length - 1]
    if (last && r.index < last.index + last.length) continue
    kept.push(r)
  }
  return kept
}

export function findDueCandidates(text: string, today: Date): DueCandidate[] {
  const todayYmd = toYMD(today)
  const map = new Map<YMD, DueCandidate>()
  for (const r of scanDates(text, today)) {
    if (!r.date) continue
    const date = toYMD(r.date)
    const after = text.slice(r.index + r.length, r.index + r.length + 16)
    const before = text.slice(Math.max(0, r.index - 12), r.index)
    let score = 0
    if (DUE_HINT.test(after)) score += 3
    if (DUE_BEFORE.test(before)) score += 3
    if (date < todayYmd) score -= 2
    const lineStart = text.lastIndexOf('\n', r.index) + 1
    const lineEnd = text.indexOf('\n', r.index)
    const line = text.slice(lineStart, lineEnd < 0 ? undefined : lineEnd).trim()
    const prev = map.get(date)
    if (!prev || prev.score < score) map.set(date, { date, text: maskSensitive(line).slice(0, 80), score })
  }
  return [...map.values()].sort((a, b) => b.score - a.score || a.date.localeCompare(b.date))
}

/* ---------- 제목·요약 ---------- */

const GREETING =
  /^(안녕|수고|고생|감사|늘\s|항상|좋은\s|반갑|[가-힣A-Za-z]{1,10}\s*(님|께|대표님|팀장님|과장님|매니저님|책임님)[,.\s!]*$|[가-힣]{2,4}입니다\.?$|(from|to|cc|보낸|받는|날짜|date|sent)\s*[:：])/i
const SUBJECT = /^\s*(?:제목|subject|re|fw|fwd)\s*[:：]\s*/i
const isGreeting = (s: string) =>
  GREETING.test(s) ||
  (s.length <= 30 && /(안녕하|수고\s?많|감사합니다|감사드립니다|고맙습니다|드림\.?$|올림\.?$)/.test(s)) ||
  (s.length <= 25 && /입니다\.?$/.test(s) && !/(요청|필요|마감|까지)/.test(s))
const REQUEST =
  /(요청|부탁|주시기|주세요|주십시오|바랍니다|바라며|필요합니다|해\s*주시|회신|제출|송부|전달|검토|확인\s*부탁|공유|준비|마감|까지)/

const splitSentences = (s: string) =>
  s
    .replace(/\r/g, '')
    .split(/(?<=[.!?。])\s+|(?<=다\.)|\n+/)
    .map((x) => x.trim())
    .filter(Boolean)

function pickTitle(lines: string[]) {
  const subject = lines.find((l) => SUBJECT.test(l))
  if (subject) return subject.replace(SUBJECT, '').replace(SUBJECT, '').trim()
  const body = lines.find((l) => !isGreeting(l) && l.length >= 4 && !/^[-=_*#>]+$/.test(l))
  const first = (body ?? lines[0] ?? '').replace(/^[-*•·>\s]+/, '')
  // 본문 첫 줄이면 첫 문장만
  return splitSentences(first)[0] ?? first
}

function shorten(s: string, max: number) {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}

/* ---------- 필요 서류 ---------- */

const DOC_SUFFIX =
  '계약서|견적서|확인서|증명서|결과서|보고서|계획서|명세서|설계서|정의서|기획서|제안서|등록증|사본|신분증|산출물|목록|리스트|자료|문서|파일|내역서|거래내역|청구서|세금계산서|영수증|이력서|포트폴리오|서약서|동의서|NDA|매뉴얼|가이드|소스코드|소스|화면설계|시안'
const DOC_END = new RegExp(`(?:${DOC_SUFFIX})$`, 'i')
const PARTICLE = /(을|를|과|와|및|도|은|는|이|가|에|의|로|으로|까지|에게|만|랑|이랑)$/
/** 조사처럼 끝나지만 명사인 말 */
const NOUN_EXCEPT = new Set(['결과', '성과', '효과', '부과', '통과', '평가', '단가', '대가', '정도', '경로', '보도', '시도', '데이터', '서버', '수정', '최종'])
const DOC_CONTEXT = /(첨부|제출|송부|보내|전달|회신|준비|공유|업로드|요청|필요|검토|작성|서명|날인|발행)/
const STOP_WORD = /^(첨부|해당|관련|아래|위|본|이|그|저희|귀사|모든|각|기타|추가|필요한|요청|다음|기존|함께|별도|미리|꼭|반드시|주|달|말|이번|금주|차주|오늘|내일|모레|.*요일|.*까지|.*부터|.*하여|.*해서|.*하고|.*에서)$/
const BULLET = /^\s*(?:[-*•·▶▪◦○●□■✓✔]|\d{1,2}[.)]|[①-⑳]|[가-하][.)])\s*(.+)$/
const GENERIC = new Set(['자료', '문서', '파일', '목록', '리스트', '첨부파일', '사본', '소스'])

/** 끝의 조사를 떼어 냄 (명사 예외는 유지) */
function stripParticle(tok: string) {
  if (NOUN_EXCEPT.has(tok)) return { core: tok, hadParticle: false }
  const m = PARTICLE.exec(tok)
  if (!m || m.index === 0) return { core: tok, hadParticle: false }
  return { core: tok.slice(0, m.index), hadParticle: true }
}

/** 한 줄에서 '…서/…본/…목록' 등으로 끝나는 서류 이름을 찾음 (앞 낱말 최대 2개 포함) */
function docsInLine(line: string): string[] {
  const toks = line
    .replace(/[“”"'`(){}[\]<>]/g, ' ')
    .split(/[\s,，、/]+/)
    .filter(Boolean)
  const clean = (t: string) => t.replace(/[.!?:;~]+$/, '')
  const out: string[] = []
  for (let i = 0; i < toks.length; i++) {
    const { core } = stripParticle(clean(toks[i]))
    if (!DOC_END.test(core) || core.length < 2) continue
    const words = [core]
    for (let j = i - 1; j >= Math.max(0, i - 2); j--) {
      const raw = toks[j]
      if (/[.!?:;]$/.test(raw) || /(니다|세요|해요|어요|아요|하고|하며|하면|해서|드리며)$/.test(raw)) break
      const t = clean(raw)
      const s = stripParticle(t)
      if (s.hadParticle || /\d/.test(t) || STOP_WORD.test(t) || DOC_CONTEXT.test(t) || !/^[가-힣A-Za-z·]+$/.test(t)) break
      words.unshift(t)
    }
    out.push(words.join(' '))
  }
  return out
}

export function findDocs(text: string): string[] {
  const out: string[] = []
  const add = (s: string) => {
    const t = maskSensitive(s.replace(/\s+/g, ' ').trim())
    if (t.length < 2 || t.length > MAIL_DOC_MAX || GENERIC.has(t)) return
    if (out.some((x) => x === t || x.includes(t))) return
    const shorter = out.findIndex((x) => t.includes(x))
    if (shorter >= 0) out.splice(shorter, 1)
    out.push(t)
  }
  const lines = text.replace(/\r/g, '').split('\n')
  const mailHasContext = DOC_CONTEXT.test(text)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (SUBJECT.test(line)) continue
    const b = BULLET.exec(line)
    if (b && mailHasContext) {
      const item = b[1].replace(/\s*[:：]\s.*$/, '').trim()
      if (item.length <= 40 && !/[?？]$/.test(item) && !/(니다|해요|세요)\.?$/.test(item)) {
        add(item)
        continue
      }
    }
    const prev = lines[i - 1] ?? ''
    if (!DOC_CONTEXT.test(line) && !(DOC_CONTEXT.test(prev) && /[:：]\s*$/.test(prev))) continue
    for (const d of docsInLine(line)) add(d)
  }
  return out.slice(0, MAIL_DOCS_MAX)
}

/* ---------- 종합 ---------- */

export function extractMail(raw: string, today: Date = new Date()): MailExtraction {
  const text = raw.slice(0, MAIL_BODY_MAX).replace(/\r\n?/g, '\n')
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const title = shorten(maskSensitive(pickTitle(lines)), MAIL_TITLE_MAX)

  const sentences = splitSentences(
    text
      .split('\n')
      .filter((l) => !SUBJECT.test(l) && !BULLET.test(l))
      .join('\n'),
  ).filter((s) => !isGreeting(s) && s.length >= 6)
  const requests = sentences.filter((s) => REQUEST.test(s)).slice(0, 2)
  const picked =
    requests.length >= 2 || !sentences.length
      ? requests
      : sentences.filter((s) => requests.includes(s) || s === sentences.find((x) => !requests.includes(x))).slice(0, 2)
  const summary = shorten(maskSensitive(picked.join(' ')), MAIL_SUMMARY_MAX)

  const dueCandidates = findDueCandidates(text, today)
  const best = dueCandidates[0]
  return {
    title,
    summary,
    due: best && best.score > 0 ? best.date : undefined,
    dueCandidates,
    docs: findDocs(text),
    sensitive: findSensitive(text),
  }
}
